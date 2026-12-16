import { PrismaMariaDb } from "@prisma/adapter-mariadb";

import { PrismaClient } from "@/generated/prisma/client";
import { RELATION_TARGETS } from "@/generated/soft-delete-relations";
import { filterNestedSoftDeletes } from "@/lib/soft-delete";

/**
 * Model yang memakai soft delete (PLAN D7). Klaim tidak pernah dihapus permanen —
 * pembatalan diwakili status, bukan penghapusan baris (§4).
 */
const SOFT_DELETE_MODELS = new Set([
  "Department",
  "Role",
  "User",
  "NonConformanceDetail",
  "ProductCategory",
  "InitialDocument",
  "Customer",
  "Part",
  "RecipientGroup",
  "EmailTemplate",
  "Claim",
  "ClaimPart",
  "Cpar",
  "CparSection",
  "Verification",
  "MonitoringPeriod",
  "MonitoringCheckItem",
  "MonitoringResult",
  "ImprovementReport",
  "Attachment",
  "GeneratedDocument",
  "Notification",
]);

/**
 * Operasi baca yang ikut disaring soft delete.
 *
 * `groupBy` sempat tidak terdaftar, dan akibatnya tidak terlihat sampai dua grafik pada
 * satu halaman menyebut angka yang berbeda untuk hal yang sama — satu memakai
 * `findMany` (tersaring), satu memakai `groupBy` (tidak). Yang terdampak bukan hanya
 * grafik:
 *
 *   · gerbang evidence CPAR menghitung lampiran lewat `groupBy`, sehingga berkas yang
 *     sudah dihapus tetap terhitung dan submit lolos atas bukti yang tidak ada lagi;
 *   · lembar CPAR mencetak jumlah evidence dari hitungan yang sama;
 *   · pemakaian part di Master Data ikut menghitung klaim yang sudah dihapus.
 *
 * Tidak ada satu pun pemanggil yang menginginkan baris terhapus ikut terhitung, jadi
 * yang diperbaiki daftarnya — bukan tiap pemanggilnya satu per satu.
 */
const READ_OPERATIONS = new Set([
  "findMany",
  "findFirst",
  "findFirstOrThrow",
  "findUnique",
  "findUniqueOrThrow",
  "count",
  "aggregate",
  "groupBy",
]);

type QueryArgs = { where?: Record<string, unknown> } & Record<string, unknown>;

/**
 * Menyiapkan argumen baca: relasi bertingkat disaring untuk **setiap** model, lalu
 * `deletedAt: null` dipaksakan di tingkat atas hanya untuk model soft delete.
 *
 * Dipisahkan dari ekstensi agar bisa diuji tanpa basis data — tanpa ini, penyambungan
 * ekstensi tidak tersentuh uji mana pun, dan justru di situ lubangnya pernah ada.
 */
export function prepareReadArgs(model: string | undefined, operation: string, args: object): object {
  if (model === undefined || !READ_OPERATIONS.has(operation)) return args;

  /*
   * Relasi bertingkat disaring untuk setiap model, bukan hanya model soft delete:
   * `userRole.findMany({ include: { user: true } })` berjalan pada UserRole yang bukan
   * soft delete, tetapi memuat User yang soft delete.
   *
   * Ekstensi Prisma hanya memotong operasi tingkat atas; relasi di dalam include,
   * select, dan where tidak pernah melewatinya. Lihat
   * docs/adr/0002-penyaringan-include-bertingkat.md.
   */
  const nested = filterNestedSoftDeletes(model, args, {
    relations: RELATION_TARGETS,
    softDeleteModels: SOFT_DELETE_MODELS,
  }) as QueryArgs;

  if (!SOFT_DELETE_MODELS.has(model)) return nested;

  /*
   * Penyaring tingkat atas dipaksakan, sedangkan yang bertingkat menghormati
   * `deletedAt` yang ditulis pemanggil. Bedanya disengaja: tidak ada jalur membaca
   * baris terhapus pada model yang sedang ditanyakan langsung, sementara satu tempat
   * memang perlu menampilkan relasi yang dibatalkan — kartu CPAR pada halaman klaim.
   * Jalan keluarnya `deletedAt: undefined` pada where relasinya, yang bertipe sah dan
   * terbaca sebagai pernyataan.
   */
  return { ...nested, where: { ...(nested.where ?? {}), deletedAt: null } };
}

function createPrismaClient() {
  const connectionString = process.env.DATABASE_URL;

  if (!connectionString) {
    throw new Error("DATABASE_URL belum diset. Salin .env.example ke .env terlebih dahulu.");
  }

  const base = new PrismaClient({
    /*
     * Adapter MariaDB, bukan MySQL: Prisma tidak menerbitkan `@prisma/adapter-mysql`.
     * Driver `mariadb` berbicara protokol MySQL dan menyertakan
     * `caching-sha2-password-auth`, sehingga autentikasi bawaan MySQL 8 bekerja tanpa
     * menurunkan plugin akun ke `mysql_native_password`.
     */
    adapter: new PrismaMariaDb(connectionString),
  });

  return base.$extends({
    name: "soft-delete",
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          if (model !== undefined && READ_OPERATIONS.has(operation)) {
            return query(prepareReadArgs(model, operation, args as object) as typeof args);
          }

          // Penghapusan permanen ditutup di lapisan ini agar tidak ada jalur yang lolos
          // karena lupa memakai helper. Gunakan softDelete() di server action.
          if (
            model !== undefined &&
            SOFT_DELETE_MODELS.has(model) &&
            (operation === "delete" || operation === "deleteMany")
          ) {
            throw new Error(
              `Hard delete tidak diizinkan pada model ${model}. Pakai soft delete (set deletedAt).`,
            );
          }

          return query(args);
        },
      },
    },
  });
}

type ExtendedPrismaClient = ReturnType<typeof createPrismaClient>;

/**
 * Klien di dalam `db.$transaction(...)`. Tipe bawaan `Prisma.TransactionClient` tidak
 * cocok di sini karena klien kita sudah diperluas extension soft delete, jadi tipenya
 * diturunkan dari klien yang benar-benar dipakai.
 */
export type DbTransaction = Omit<
  ExtendedPrismaClient,
  "$connect" | "$disconnect" | "$on" | "$transaction" | "$extends"
>;

const globalForPrisma = globalThis as unknown as { prisma?: ExtendedPrismaClient };

export const db: ExtendedPrismaClient = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = db;
}
