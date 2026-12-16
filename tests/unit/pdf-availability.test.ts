import { describe, expect, it } from "vitest";

import { describeAvailability, pdfAvailability } from "@/lib/pdf";

/**
 * Pencetakan PDF berjalan di dalam `after()`, sesudah respons terkirim, sehingga server
 * action tidak pernah tahu hasilnya. Satu-satunya cara pengguna mengetahui kegagalannya
 * adalah lewat pemeriksaan ini — kalau ia salah, kegagalannya kembali menjadi diam.
 *
 * Jalur gagal diuji lewat `describeAvailability`, bukan `pdfAvailability`. Versi pertama
 * uji ini memanggil yang kedua dan membungkus asersinya dalam `if (!available)`; di mesin
 * ini Chromium ada, jadi ketiga asersi itu tidak pernah dijalankan dan uji hijau tanpa
 * menguji apa pun.
 */

describe("describeAvailability", () => {
  it("tersedia bila ada jalur Chromium", () => {
    expect(describeAvailability("/usr/bin/chromium")).toEqual({ available: true, reason: null });
  });

  it("tidak tersedia bila tidak ada satu pun", () => {
    expect(describeAvailability(null).available).toBe(false);
  });

  it("selalu menyertakan alasan ketika tidak tersedia", () => {
    expect(describeAvailability(null).reason).toBeTruthy();
  });

  it("menyebut sebabnya, supaya yang membaca tahu apa yang harus dipasang", () => {
    expect(describeAvailability(null).reason).toMatch(/Chromium tidak terpasang/);
  });

  it("menyebut jalan keluarnya, bukan hanya kegagalannya", () => {
    // Pengguna yang kehilangan PDF otomatis masih bisa mencetak dari peramban.
    expect(describeAvailability(null).reason).toMatch(/Print/);
  });
});

describe("pdfAvailability", () => {
  it("mengembalikan bentuk yang sama apa pun keadaan mesinnya", () => {
    const result = pdfAvailability();

    expect(Object.keys(result).sort()).toEqual(["available", "reason"]);
    expect(typeof result.available).toBe("boolean");
    // Tersedia berarti tidak perlu alasan; tidak tersedia berarti alasannya wajib ada.
    expect(result.available ? "ada" : result.reason).toBeTruthy();
  });
});
