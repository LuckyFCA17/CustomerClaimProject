-- Notifikasi §8: pembatalan dikabarkan ke penerima yang sama dengan CPAR_REQUEST.
-- Didahulukan mengikuti urutan yang dihasilkan `prisma migrate diff`.
ALTER TYPE "NotificationType" ADD VALUE 'CPAR_CANCELLED';

-- Pembatalan CPAR. `deletedAt` menyaring, tiga kolom di bawah memberi makna.
--
-- Keduanya diset bersama dengan sengaja: nomor CPAR tidak pernah dipakai ulang, jadi
-- membatalkan NID/CPAR/26/0003 meninggalkan lubang permanen pada urutan nomor. Soft
-- delete biasa membuat barisnya hilang dari semua layar tanpa penjelasan, dan lubang
-- nomor urut tanpa penjelasan adalah persis yang membuat orang mengira data hilang.
ALTER TABLE "Cpar" ADD COLUMN     "cancelReason" TEXT,
ADD COLUMN     "cancelledAt" TIMESTAMP(3),
ADD COLUMN     "cancelledById" TEXT;

-- Kartu CPAR adalah satu-satunya tempat yang sengaja menampilkan CPAR dibatalkan, dan ia
-- menyaring atas kolom ini.
CREATE INDEX "Cpar_cancelledAt_idx" ON "Cpar"("cancelledAt");

-- ON DELETE SET NULL, bukan CASCADE: pembatalan harus tetap terbaca meski akun yang
-- membatalkannya kelak dihapus. Yang hilang cuma namanya, bukan fakta pembatalannya.
ALTER TABLE "Cpar" ADD CONSTRAINT "Cpar_cancelledById_fkey" FOREIGN KEY ("cancelledById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
