/**
 * Menyuntikkan `deletedAt: null` ke relasi bertingkat.
 *
 * Ekstensi query Prisma hanya memotong operasi tingkat atas. Relasi yang dimuat lewat
 * `include`/`select`, dan relasi yang disaring lewat `where`, diselesaikan di dalam
 * operasi induknya dan tidak pernah melewati ekstensi — dibuktikan dengan menjalankan
 * ekstensinya tanpa database: callback terpanggil sekali, untuk model induk saja.
 *
 * Tanpa ini, baris yang sudah dihapus lunak ikut terbaca lewat include, dan ikut
 * meloloskan induknya lewat filter `some`. Yang kedua adalah kebocoran izin:
 * `visibleClaimsWhere` memberi departemen akses ke klaim lewat `cpars: { some: … }`,
 * jadi CPAR yang dibatalkan akan tetap membuka klaimnya.
 *
 * Murni dan tanpa impor Prisma, supaya dapat diuji tanpa basis data.
 * Lihat docs/adr/0002-penyaringan-include-bertingkat.md.
 */

export type RelationTargets = Readonly<Record<string, Readonly<Record<string, string>>>>;

/** Operator filter relasi yang aman disisipi syarat tambahan. */
const RELATION_FILTERS = ["some", "none", "is", "isNot"] as const;

/**
 * `every` sengaja tidak ditangani.
 *
 * `every: { X, deletedAt: null }` berarti "setiap baris terkait memenuhi X **dan** belum
 * dihapus" — jadi satu baris terhapus saja membuat seluruh filter bernilai salah. Yang
 * dimaksud sebenarnya "setiap baris yang masih hidup memenuhi X", dan itu tidak dapat
 * dinyatakan dengan menambah syarat ke objek yang sama. Tidak dipakai di kode ini; bila
 * nanti dipakai, penyaringnya ditulis di pemanggil.
 */
const UNSAFE_RELATION_FILTER = "every";

type Dict = Record<string, unknown>;

const isDict = (value: unknown): value is Dict =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export interface SoftDeleteOptions {
  readonly relations: RelationTargets;
  readonly softDeleteModels: ReadonlySet<string>;
}

/** Menambahkan `deletedAt: null` pada sebuah `where`, tanpa menimpa milik pemanggil. */
function withDeletedAtNull(where: unknown): Dict {
  const base = isDict(where) ? where : {};

  // Pemanggil yang sudah menyebut deletedAt sendiri dibiarkan — ia sedang menyatakan
  // maksud, dan menimpanya akan membuat maksud itu hilang tanpa jejak.
  if ("deletedAt" in base) return base;

  return { ...base, deletedAt: null };
}

/** Menelusuri `include`/`select` dan menyisipkan penyaring pada relasi soft delete. */
function walkSelection(model: string, selection: unknown, options: SoftDeleteOptions): unknown {
  if (!isDict(selection)) return selection;

  const fields = options.relations[model] ?? {};
  const out: Dict = {};

  for (const [key, value] of Object.entries(selection)) {
    const target = fields[key];

    if (!target) {
      // Bukan relasi — kolom skalar, atau `_count` yang isinya relasi juga.
      out[key] = key === "_count" ? walkCount(model, value, options) : value;
      continue;
    }

    if (value === false || value === undefined) {
      out[key] = value;
      continue;
    }

    const soft = options.softDeleteModels.has(target);
    const nested = isDict(value) ? value : {};

    const next: Dict = { ...nested };
    if (soft) next.where = withDeletedAtNull(nested.where);
    if (nested.where !== undefined && !soft) next.where = walkWhere(target, nested.where, options);
    if (nested.select !== undefined) next.select = walkSelection(target, nested.select, options);
    if (nested.include !== undefined) next.include = walkSelection(target, nested.include, options);

    out[key] = next;
  }

  return out;
}

/** `_count: { select: { relasi: true } }` menghitung baris, jadi ia bocor dengan cara yang sama. */
function walkCount(model: string, value: unknown, options: SoftDeleteOptions): unknown {
  if (!isDict(value) || !isDict(value.select)) return value;

  const fields = options.relations[model] ?? {};
  const select: Dict = {};

  for (const [key, inner] of Object.entries(value.select)) {
    const target = fields[key];

    if (!target || !options.softDeleteModels.has(target)) {
      select[key] = inner;
      continue;
    }

    const nested = isDict(inner) ? inner : {};
    select[key] = { ...nested, where: withDeletedAtNull(nested.where) };
  }

  return { ...value, select };
}

/** Menelusuri `where` dan menyisipkan penyaring pada filter relasi. */
function walkWhere(model: string, where: unknown, options: SoftDeleteOptions): unknown {
  if (!isDict(where)) return where;

  const fields = options.relations[model] ?? {};
  const out: Dict = {};

  for (const [key, value] of Object.entries(where)) {
    // AND / OR / NOT membawa kondisi pada model yang sama.
    if (key === "AND" || key === "OR" || key === "NOT") {
      out[key] = Array.isArray(value)
        ? value.map((entry) => walkWhere(model, entry, options))
        : walkWhere(model, value, options);
      continue;
    }

    const target = fields[key];

    if (!target || !isDict(value)) {
      out[key] = value;
      continue;
    }

    const soft = options.softDeleteModels.has(target);
    const branch: Dict = { ...value };

    for (const op of RELATION_FILTERS) {
      if (!(op in branch)) continue;
      const inner = walkWhere(target, branch[op], options);
      branch[op] = soft ? withDeletedAtNull(inner) : inner;
    }

    if (UNSAFE_RELATION_FILTER in branch) {
      branch[UNSAFE_RELATION_FILTER] = walkWhere(target, branch[UNSAFE_RELATION_FILTER], options);
    }

    out[key] = branch;
  }

  return out;
}

/**
 * Argumen query dengan seluruh relasi bertingkatnya tersaring.
 *
 * `where` tingkat atas tidak disentuh di sini — ekstensi sudah menanganinya. Yang
 * ditangani adalah relasi **di dalamnya**.
 */
export function filterNestedSoftDeletes<T>(model: string, args: T, options: SoftDeleteOptions): T {
  if (!isDict(args)) return args;

  const out: Dict = { ...args };

  if (args.where !== undefined) out.where = walkWhere(model, args.where, options);
  if (args.select !== undefined) out.select = walkSelection(model, args.select, options);
  if (args.include !== undefined) out.include = walkSelection(model, args.include, options);

  return out as T;
}
