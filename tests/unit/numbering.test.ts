import { describe, expect, it } from "vitest";

import { draftLabel, nextClaimNo, nextCparNo, type CounterClient } from "@/lib/numbering";

/**
 * Basis data palsu yang meniru idiom MySQL, bukan Postgres.
 *
 * Yang ditiru bukan hanya hasilnya melainkan jebakannya: `lastInsertId` hidup **per
 * koneksi** dan tidak disentuh pada baris baru, persis seperti MySQL ketika kolom id-nya
 * bukan AUTO_INCREMENT. Tabelnya dipakai bersama seluruh koneksi.
 *
 * Pemisahan koneksi inilah yang membuat uji di bawah dapat membedakan dua hal yang
 * berbeda: nomor yang benar pada satu transaksi, dan nomor yang kacau ketika dua
 * pemanggil berbagi koneksi.
 */
function fakeDatabase() {
  // Satu tabel Counter, dipakai bersama — seperti basis data sungguhan.
  const table = new Map<string, number>();
  const calls: string[] = [];

  /** Satu koneksi; `$transaction` Prisma mengunci tepat satu untuk tiap pemanggil. */
  function connect(): CounterClient {
    let lastInsertId = 0;

    return {
      async $executeRaw(_query: TemplateStringsArray, ...values: unknown[]): Promise<number> {
        const key = `${String(values[1])}/${String(values[2])}`;
        calls.push(key);

        const current = table.get(key);

        if (current === undefined) {
          table.set(key, 1);
          // Baris baru: LAST_INSERT_ID sengaja TIDAK diubah.
          return 1;
        }

        table.set(key, current + 1);
        lastInsertId = current + 1;
        return 2;
      },
      // Tanpa parameter: isinya tidak dipakai, dan TypeScript menerima fungsi dengan
      // parameter lebih sedikit daripada signature-nya.
      async $queryRaw<T>(): Promise<T> {
        return [{ value: lastInsertId }] as T;
      },
    };
  }

  return { connect, calls };
}

/** Satu koneksi, untuk pemanggilan berurutan. */
function fakeClient(): CounterClient & { calls: string[] } {
  const database = fakeDatabase();

  return Object.assign(database.connect(), { calls: database.calls });
}

describe("penomoran klaim", () => {
  it("mengikuti format NID/CC/{YY}/{MM}/{0001}", async () => {
    const client = fakeClient();
    const claimNo = await nextClaimNo(client, new Date("2026-08-09T03:00:00Z"));

    expect(claimNo).toBe("NID/CC/26/08/0001");
  });

  it("memakai nol di depan sampai empat digit", async () => {
    const client = fakeClient();
    const date = new Date("2026-08-09T03:00:00Z");

    let last = "";
    for (let index = 0; index < 12; index += 1) {
      last = await nextClaimNo(client, date);
    }

    expect(last).toBe("NID/CC/26/08/0012");
  });

  it("mereset pencacah tiap bulan", async () => {
    const client = fakeClient();

    await nextClaimNo(client, new Date("2026-07-31T03:00:00Z"));
    const august = await nextClaimNo(client, new Date("2026-08-01T03:00:00Z"));

    expect(august).toBe("NID/CC/26/08/0001");
    expect(client.calls).toEqual(["CLAIM/26-07", "CLAIM/26-08"]);
  });

  it("tidak pernah mengeluarkan nomor kembar walau permintaan datang bersamaan", async () => {
    /*
     * Tiap pemanggil memperoleh koneksinya sendiri, karena di produksi tiap pemanggil
     * berada di dalam `$transaction`-nya sendiri dan transaksi interaktif Prisma mengunci
     * satu koneksi untuk dirinya.
     */
    const database = fakeDatabase();
    const date = new Date("2026-08-09T03:00:00Z");

    const numbers = await Promise.all(
      Array.from({ length: 50 }, () => nextClaimNo(database.connect(), date)),
    );

    expect(new Set(numbers).size).toBe(50);
  });

  it("MENGELUARKAN nomor kembar bila koneksinya dipakai bersama", async () => {
    /*
     * Uji ini merekam kelemahan yang disengaja, bukan perilaku yang diinginkan.
     *
     * Idiom MySQL butuh dua pernyataan, dan `LAST_INSERT_ID()` adalah nilai per koneksi.
     * Dipanggil di luar transaksi, dua permintaan bersamaan dapat berbagi satu koneksi
     * dari pool, dan yang kedua membaca nomor milik yang pertama. Pada Postgres dulu satu
     * pernyataan `RETURNING` sudah cukup, sehingga melanggar syarat transaksi tidak
     * berakibat apa-apa — sekarang berakibat nomor klaim kembar.
     *
     * Kalau uji ini suatu hari gagal karena nomornya ternyata unik, berarti idiomnya sudah
     * berubah dan syarat transaksi di `numbering.ts` perlu dibaca ulang, bukan dipercaya.
     */
    const client = fakeClient();
    const date = new Date("2026-08-09T03:00:00Z");

    const numbers = await Promise.all(
      Array.from({ length: 10 }, () => nextClaimNo(client, date)),
    );

    expect(new Set(numbers).size).toBeLessThan(10);
  });
});

describe("penomoran CPAR", () => {
  it("mengikuti format NID/CPAR/{YY}/{0001} dan direset tiap tahun", async () => {
    const client = fakeClient();

    expect(await nextCparNo(client, new Date("2026-03-02T03:00:00Z"))).toBe("NID/CPAR/26/0001");
    expect(await nextCparNo(client, new Date("2026-11-20T03:00:00Z"))).toBe("NID/CPAR/26/0002");
    expect(await nextCparNo(client, new Date("2027-01-04T03:00:00Z"))).toBe("NID/CPAR/27/0001");
  });

  it("memakai bucket tahunan, bukan bulanan", async () => {
    const client = fakeClient();

    await nextCparNo(client, new Date("2026-03-02T03:00:00Z"));

    expect(client.calls).toEqual(["CPAR/26"]);
  });
});

describe("label draft", () => {
  it("memberi penanda ringkas untuk klaim yang belum punya Claim No", () => {
    expect(draftLabel("cmslrzvtk001ldx7dcvqgtocf")).toBe("DRAFT-QGTOCF");
  });
});

describe("idiom MySQL pada pencacah", () => {
  it("memberi nomor 1 pada bucket baru tanpa membaca LAST_INSERT_ID", async () => {
    /*
     * Inilah regresi yang paling mudah lolos. Pada baris baru MySQL tidak mengisi
     * `LAST_INSERT_ID()`, jadi membacanya akan mengembalikan nol pada koneksi segar — dan
     * nomor klaim pertama bulan itu menjadi NID/CC/26/08/0000.
     */
    const client = fakeClient();

    expect(await nextClaimNo(client, new Date("2026-08-09T03:00:00Z"))).toBe(
      "NID/CC/26/08/0001",
    );
  });

  it("tidak tertukar nomor antar bucket pada koneksi yang sama", async () => {
    /*
     * Setelah bucket CLAIM naik ke 3, `LAST_INSERT_ID` pada koneksi itu bernilai 3. Bucket
     * CPAR yang baru dibuat sesudahnya harus tetap mulai dari 1, bukan mewarisi 3.
     */
    const client = fakeClient();
    const date = new Date("2026-08-09T03:00:00Z");

    await nextClaimNo(client, date);
    await nextClaimNo(client, date);
    await nextClaimNo(client, date);

    expect(await nextCparNo(client, date)).toBe("NID/CPAR/26/0001");
  });

  it("menaikkan nomor lewat LAST_INSERT_ID pada baris yang sudah ada", async () => {
    const client = fakeClient();
    const date = new Date("2026-08-09T03:00:00Z");

    expect(await nextClaimNo(client, date)).toBe("NID/CC/26/08/0001");
    expect(await nextClaimNo(client, date)).toBe("NID/CC/26/08/0002");
    expect(await nextClaimNo(client, date)).toBe("NID/CC/26/08/0003");
  });
});
