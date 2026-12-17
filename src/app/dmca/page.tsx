import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "DMCA & Penghapusan Konten | Kitsune",
  description:
    "Kebijakan DMCA Kitsune (anime.pbs.my.id): tidak menyimpan file video di server. Prosedur penghapusan konten oleh pemegang hak cipta via support@pbs.my.id.",
};

const CONTACT = "support@pbs.my.id";

export default function DmcaPage() {
  return (
    <main className="mx-auto w-full max-w-3xl px-5 pt-28 pb-16 text-slate-200">
      <h1 className="text-3xl font-bold text-white mb-2">DMCA &amp; Penghapusan Konten</h1>
      <p className="text-sm text-slate-400 mb-8">
        Terakhir diperbarui: 12 Desember 2026 · PRIMEBYTE STUDIO DIGITAL
      </p>

      <section className="space-y-4 text-[15px] leading-relaxed">
        <p>
          <strong className="text-white">Kitsune (anime.pbs.my.id)</strong> adalah layanan
          indeks dan pemutar yang <em>tidak mengunggah, tidak menyimpan, dan tidak mendistribusikan</em> file
          video di server kami sendiri. Semua konten media dihosting oleh layanan pihak ketiga
          yang independen, dan situs ini hanya menautkan ke sumber-sumber tersebut untuk tujuan
          penemuan dan informasi.
        </p>
        <p>
          Kami menghormati hak kekayaan intelektual pihak lain dan berkomitmen untuk
          menindaklanjuti setiap permintaan penghapusan yang sah dari pemegang hak cipta.
        </p>

        <h2 className="text-xl font-semibold text-white pt-4">Cara mengajukan permintaan penghapusan</h2>
        <p>Kirim email ke <a className="text-pink-400 underline" href={`mailto:${CONTACT}`}>{CONTACT}</a> dengan subjek <em>“DMCA Takedown Request”</em> dan sertakan:</p>
        <ol className="list-decimal pl-6 space-y-2">
          <li>Nama lengkap dan organisasi (jika ada) pemegang hak cipta.</li>
          <li>Judul karya serta URL spesifik di anime.pbs.my.id yang ingin dihapus.</li>
          <li>Pernyataan bahwa Anda adalah pemilik hak cipta atau berwenang bertindak atas nama pemilik.</li>
          <li>Pernyataan iktikad baik (<em>good faith</em>) bahwa penggunaan tersebut tidak diizinkan oleh pemilik hak cipta, agennya, atau hukum.</li>
          <li>Tanda tangan elektronik atau fisik Anda.</li>
          <li>Alamat email yang dapat dihubungi untuk tindak lanjut.</li>
        </ol>

        <h2 className="text-xl font-semibold text-white pt-4">Proses tindak lanjut</h2>
        <p>
          Setelah permintaan lengkap diterima, kami akan meninjau dan menonaktifkan tautan ke
          konten tersebut dari indeks kami secepatnya, umumnya dalam <strong className="text-white">1×24 jam kerja</strong>.
          Penghapusan pada situs ini berarti tautan tidak lagi ditampilkan; file asal berada di
          server pihak ketiga dan penghapusannya sepenuhnya berada di bawah kendali pemilik server tersebut.
        </p>

        <h2 className="text-xl font-semibold text-white pt-4">Kontra-pemberitahuan (counter-notification)</h2>
        <p>
          Jika Anda yakin konten Anda dihapus karena kesalahan atau salah identifikasi, Anda dapat
          menghubungi <a className="text-pink-400 underline" href={`mailto:${CONTACT}`}>{CONTACT}</a> dengan
          informasi pengajuan kontra-pemberitahuan sesuai ketentuan yang berlaku.
        </p>

        <h2 className="text-xl font-semibold text-white pt-4">Laporan penyalahgunaan lain</h2>
        <p>
          Untuk laporan lain di luar hak cipta (tautan rusak, subtitle salah, atau konten tidak pantas),
          silakan hubungi <a className="text-pink-400 underline" href={`mailto:${CONTACT}`}>{CONTACT}</a> dengan
          menyebutkan URL halaman dan deskripsi masalahnya.
        </p>

        <p className="pt-4 text-sm text-slate-400">
          Halaman ini disediakan oleh <strong className="text-slate-200">PRIMEBYTE STUDIO DIGITAL</strong> selaku
          pengelola anime.pbs.my.id.
        </p>
      </section>

      <div className="mt-10">
        <Link href="/" className="inline-flex rounded-xl bg-[#e9376b] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#d42d5e]">
          ← Kembali ke Beranda
        </Link>
      </div>
    </main>
  );
}
