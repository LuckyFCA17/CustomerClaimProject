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

  it("tidak memberi deletedAt tingkat atas pada model yang bukan soft delete", () => {
    const result = prepareReadArgs("UserRole", "findMany", {
      include: { user: true },
    }) as { where?: object; include: { user: unknown } };

    expect(result.where).toBeUndefined();
  });

  it("TIDAK menyuntikkan where pada relasi to-one — Prisma menolaknya", () => {
    /*
     * Regresi untuk bug yang merusak login portal.
     *
     * `User.department` dan `UserRole.role` keduanya to-one. Prisma hanya menerima
     * `select` pada include relasi to-one; mengirim `where` membuat SELURUH query gagal
     * dengan "Unknown argument `where`" — bukan relasinya yang kosong, melainkan
     * `user.findUnique` yang tidak jalan sama sekali, sehingga tidak ada yang bisa masuk
     * ke portal.
     *
     * Ini bentuk query autentikasi yang sebenarnya, disalin dari jalur login.
     */
    const result = prepareReadArgs("User", "findUnique", {
      where: { email: "a@b.c" },
      include: {
        department: { select: { code: true } },
        roles: { include: { role: { select: { code: true } } } },
      },
    }) as {
      include: {
        department: { where?: unknown };
        roles: { where?: unknown; include: { role: { where?: unknown } } };
      };
    };

    // to-one: tidak boleh ada where sama sekali.
    expect(result.include.department.where).toBeUndefined();
    expect(result.include.roles.include.role.where).toBeUndefined();

    // `roles` menunjuk UserRole, yang memang bukan model soft delete — jadi ia pun tidak
    // disaring. Yang penting di sini: tidak ada `where` yang lolos ke tiga-tiganya.
    expect(result.include.roles.where).toBeUndefined();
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
    // parts → ClaimPart, cpars → Cpar: dua nama bidang berbeda, dua model berbeda,
    // keduanya daftar dan keduanya soft delete.
    const result = prepareReadArgs("Claim", "findMany", {
      include: { parts: true, cpars: true },
    }) as { include: { parts: { where: object }; cpars: { where: object } } };

    expect(result.include.parts.where).toEqual({ deletedAt: null });
    expect(result.include.cpars.where).toEqual({ deletedAt: null });
  });

  it("membiarkan relasi to-one ke model soft delete apa adanya", () => {
    /*
     * Konsekuensi yang disengaja dan harus terlihat: baris to-one yang sudah dihapus
     * lunak **tetap terbaca**. Menyembunyikannya menuntut syarat pada induknya, dan itu
     * akan menghilangkan baris induk itu sendiri — bukan menyembunyikan relasinya.
     * Pemanggil yang peduli memeriksa `deletedAt` relasinya sendiri.
     */
    const result = prepareReadArgs("Claim", "findMany", {
      include: { reviewedBy: true, productCategory: true, customer: true },
    }) as { include: Record<string, unknown> };

    expect(result.include.reviewedBy).toBe(true);
    expect(result.include.productCategory).toBe(true);
    expect(result.include.customer).toBe(true);
  });
});
