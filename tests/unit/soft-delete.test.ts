import { describe, expect, it } from "vitest";

import { filterNestedSoftDeletes, type SoftDeleteOptions } from "@/lib/soft-delete";

/**
 * Peta kecil buatan, bukan peta hasil pembangkit: yang diuji di sini perilaku
 * penelusurnya, bukan isi skema. Skema berubah; aturannya tidak.
 */
const options: SoftDeleteOptions = {
  relations: {
    Claim: { cpars: "Cpar", parts: "ClaimPart", customer: "Customer" },
    Cpar: { sections: "CparSection", cftMembers: "CparCftMember", claim: "Claim" },
  },
  // CparCftMember sengaja di luar daftar: relasi yang bukan soft delete tidak disentuh.
  softDeleteModels: new Set(["Cpar", "ClaimPart", "Customer", "CparSection", "Claim"]),
};

const run = (model: string, args: unknown) => filterNestedSoftDeletes(model, args, options);

describe("include dan select", () => {
  it("menyisipkan penyaring pada relasi soft delete", () => {
    expect(run("Claim", { include: { cpars: { orderBy: { issuedAt: "asc" } } } })).toEqual({
      include: { cpars: { orderBy: { issuedAt: "asc" }, where: { deletedAt: null } } },
    });
  });

  it("mengubah `true` menjadi objek berpenyaring", () => {
    expect(run("Claim", { include: { cpars: true } })).toEqual({
      include: { cpars: { where: { deletedAt: null } } },
    });
  });

  it("menelusuri sampai tingkat terdalam", () => {
    const out = run("Claim", {
      include: { cpars: { include: { sections: true, cftMembers: true } } },
    }) as { include: { cpars: { include: Record<string, unknown> } } };

    expect(out.include.cpars.include.sections).toEqual({ where: { deletedAt: null } });
    // CparCftMember bukan model soft delete — dibiarkan apa adanya.
    expect(out.include.cpars.include.cftMembers).toEqual({});
  });

  it("tidak menyentuh kolom skalar", () => {
    expect(run("Claim", { select: { id: true, claimNo: true } })).toEqual({
      select: { id: true, claimNo: true },
    });
  });

  it("membiarkan `false`", () => {
    expect(run("Claim", { select: { cpars: false } })).toEqual({ select: { cpars: false } });
  });

  it("tidak menimpa deletedAt yang ditulis pemanggil", () => {
    // Pemanggil yang menyebutnya sedang menyatakan maksud; menimpanya menghapus maksud itu.
    const args = { include: { cpars: { where: { deletedAt: { not: null } } } } };

    expect(run("Claim", args)).toEqual(args);
  });
});

describe("filter relasi di where", () => {
  it("menyisipkan penyaring ke dalam `some`", () => {
    expect(run("Claim", { where: { cpars: { some: { responsibleDeptId: "d1" } } } })).toEqual({
      where: { cpars: { some: { responsibleDeptId: "d1", deletedAt: null } } },
    });
  });

  it("menyisipkan penyaring ke dalam `none`", () => {
    expect(run("Claim", { where: { cpars: { none: {} } } })).toEqual({
      where: { cpars: { none: { deletedAt: null } } },
    });
  });

  it("membiarkan `every`, karena menyisipinya membalik maknanya", () => {
    // `every: { X, deletedAt: null }` berarti setiap baris memenuhi X DAN hidup — satu
    // baris terhapus membuat seluruh filter salah.
    expect(run("Claim", { where: { cpars: { every: { cycle: 1 } } } })).toEqual({
      where: { cpars: { every: { cycle: 1 } } },
    });
  });

  it("menelusuri masuk AND, OR, dan NOT", () => {
    const out = run("Claim", {
      where: { OR: [{ cpars: { some: { cycle: 1 } } }, { claimNo: "X" }] },
    }) as { where: { OR: { cpars?: { some: unknown } }[] } };

    expect(out.where.OR[0].cpars?.some).toEqual({ cycle: 1, deletedAt: null });
    expect(out.where.OR[1]).toEqual({ claimNo: "X" });
  });

  it("menelusuri relasi bersarang di dalam some", () => {
    const out = run("Claim", {
      where: { cpars: { some: { sections: { some: { key: "PROBLEM_DESCRIPTION" } } } } },
    }) as { where: { cpars: { some: { sections: { some: unknown }; deletedAt: null } } } };

    expect(out.where.cpars.some.deletedAt).toBe(null);
    expect(out.where.cpars.some.sections.some).toEqual({
      key: "PROBLEM_DESCRIPTION",
      deletedAt: null,
    });
  });
});

describe("_count", () => {
  it("menyaring hitungan relasi, karena ia menghitung baris yang sama", () => {
    expect(run("Claim", { include: { _count: { select: { cpars: true, parts: true } } } })).toEqual({
      include: {
        _count: {
          select: { cpars: { where: { deletedAt: null } }, parts: { where: { deletedAt: null } } },
        },
      },
    });
  });
});

describe("keamanan", () => {
  it("tidak mengubah argumen aslinya", () => {
    const args = { include: { cpars: true } };
    const copy = structuredClone(args);

    run("Claim", args);

    expect(args).toEqual(copy);
  });

  it("membiarkan argumen tanpa where, select, maupun include", () => {
    expect(run("Claim", { data: { claimNo: "X" } })).toEqual({ data: { claimNo: "X" } });
  });

  it("membiarkan model yang tidak ada di peta", () => {
    expect(run("TidakDikenal", { include: { apa: true } })).toEqual({ include: { apa: true } });
  });
});
