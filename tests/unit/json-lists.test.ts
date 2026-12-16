import { describe, expect, it } from "vitest";

import { CparSectionKey, RoleCode } from "@/generated/prisma/enums";
import { readEnumList, readStringList } from "@/lib/json-lists";

/**
 * Pembaca kolom Json pengganti scalar list (MySQL tidak mendukungnya).
 *
 * Yang diuji di sini perilaku pada isi yang rusak, karena itulah yang berubah: dulu
 * basis data yang menolak nilai di luar enum, sekarang pembaca ini.
 */

describe("readStringList", () => {
  it("membaca daftar teks apa adanya", () => {
    expect(readStringList(["a@b.c", "d@e.f"])).toEqual(["a@b.c", "d@e.f"]);
  });

  it("membaca null dan undefined sebagai daftar kosong", () => {
    expect(readStringList(null)).toEqual([]);
    expect(readStringList(undefined)).toEqual([]);
  });

  it("tidak melempar pada isi yang sama sekali bukan daftar", () => {
    // Satu baris rusak tidak boleh menjatuhkan halaman yang menampilkan baris lain.
    expect(readStringList({ bukan: "daftar" })).toEqual([]);
    expect(readStringList("a@b.c")).toEqual([]);
    expect(readStringList(42)).toEqual([]);
  });

  it("menolak daftar campuran, karena satu elemen salah berarti isinya tak dipercaya", () => {
    expect(readStringList(["a@b.c", 7])).toEqual([]);
  });
});

describe("readEnumList", () => {
  it("menyaring nilai yang sah dari enum", () => {
    expect(readEnumList(["QA", "QA_HEAD"], RoleCode)).toEqual(["QA", "QA_HEAD"]);
  });

  it("membuang nilai asing satu per satu, bukan seluruh daftarnya", () => {
    // Role yang dihapus dari enum tidak boleh membuat grup penerima berhenti mengirim.
    expect(readEnumList(["QA", "PABRIK_LAMA", "PRESDIR"], RoleCode)).toEqual(["QA", "PRESDIR"]);
  });

  it("bekerja untuk section CPAR juga", () => {
    expect(readEnumList(["PROBLEM_DESCRIPTION", "ngawur"], CparSectionKey)).toEqual([
      "PROBLEM_DESCRIPTION",
    ]);
  });

  it("menerima daftar nilai yang sah, bukan hanya objek enum", () => {
    expect(readEnumList(["QA", "ADMIN"], ["QA", "QA_HEAD"] as const)).toEqual(["QA"]);
  });

  it("mengembalikan daftar kosong pada isi yang rusak", () => {
    expect(readEnumList(null, RoleCode)).toEqual([]);
    expect(readEnumList("QA", RoleCode)).toEqual([]);
  });
});
