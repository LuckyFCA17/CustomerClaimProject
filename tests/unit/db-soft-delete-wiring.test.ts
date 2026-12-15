import { beforeAll, describe, expect, it } from "vitest";

/**
 * Uji penyambungan, bukan penyaringnya. `soft-delete.test.ts` menguji penelusurnya
 * dengan peta relasi buatan tangan; berkas ini memakai peta yang benar-benar dibangkitkan
 * dari skema, lewat fungsi yang benar-benar dipanggil ekstensi Prisma.
 *
 * Tanpa berkas ini, penyambungan di db.ts tidak tersentuh uji mana pun — dan justru di
 * situ lubangnya pernah ada: penyaring bertingkat yang sudah benar tetapi tidak pernah
 * dijalankan untuk model yang bukan soft delete.
 */
let prepareReadArgs: (model: string | undefined, operation: string, args: object) => object;

beforeAll(async () => {
  // PrismaPg hanya menyimpan string koneksi saat dibangun, tidak menyambung, jadi nilai
  // palsu cukup untuk mengimpor modul tanpa basis data.
  process.env.DATABASE_URL ??= "postgresql://uji:uji@127.0.0.1:5432/uji";
  ({ prepareReadArgs } = await import("@/lib/db"));
});

describe("prepareReadArgs", () => {
  it("menyaring include bertingkat pada model soft delete", () => {
    const result = prepareReadArgs("Claim", "findUnique", {
      where: { id: "k1" },
      include: { cpars: true },
    }) as { where: object; include: { cpars: { where: object } } };

    expect(result.where).toEqual({ id: "k1", deletedAt: null });
    expect(result.include.cpars.where).toEqual({ deletedAt: null });
  });

  it("tetap menyaring relasi soft delete pada model yang bukan soft delete", () => {
    const result = prepareReadArgs("UserRole", "findMany", {
      include: { user: true },
    }) as { where?: object; include: { user: { where: object } } };

    // Tidak ada deletedAt tingkat atas: UserRole bukan model soft delete.
    expect(result.where).toBeUndefined();
    expect(result.include.user.where).toEqual({ deletedAt: null });
  });

  it("menyaring relasi di dalam where — jalur kebocoran izin visibleClaimsWhere", () => {
    const result = prepareReadArgs("Claim", "findMany", {
      where: { cpars: { some: { responsibleDeptId: "d1" } } },
    }) as { where: { cpars: { some: Record<string, unknown> } } };

    expect(result.where.cpars.some).toEqual({
      responsibleDeptId: "d1",
      deletedAt: null,
    });
  });

  it("menghormati deletedAt yang ditulis pemanggil pada relasi — kartu CPAR dibatalkan", () => {
    const result = prepareReadArgs("Claim", "findUnique", {
      where: { id: "k1" },
      include: { cpars: { where: { deletedAt: undefined } } },
    }) as { include: { cpars: { where: Record<string, unknown> } } };

    expect(result.include.cpars.where).toEqual({ deletedAt: undefined });
  });

  it("membiarkan operasi tulis apa adanya", () => {
    const args = { data: { title: "x" } };

    expect(prepareReadArgs("Claim", "create", args)).toBe(args);
  });

  it("memetakan relasi lewat nama model tujuan, bukan nama bidang", () => {
    // reviewedBy, ignoredBy, createdBy semuanya menunjuk User.
    const result = prepareReadArgs("Claim", "findMany", {
      include: { reviewedBy: true, productCategory: true },
    }) as { include: { reviewedBy: { where: object }; productCategory: { where: object } } };

    expect(result.include.reviewedBy.where).toEqual({ deletedAt: null });
    expect(result.include.productCategory.where).toEqual({ deletedAt: null });
  });
});
