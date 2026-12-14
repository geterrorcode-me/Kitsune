import React from "react";
import Image from "next/image";
import Link from "next/link";

const CONTACT_EMAIL = "support@pbs.my.id";

const Footer = () => {
  return (
    <footer className="w-full bg-base-300 shadow-xl p-5 flex flex-col items-center space-y-5">
      <Image src="/icon.png" alt="logo" width="100" height="100" suppressHydrationWarning />
      <p className="text-sm text-gray-300 text-center max-w-xl">
        Kitsune does not store any files on the server, we only link to the
        media which is hosted on 3rd party services.
      </p>
      <p className="text-sm text-gray-400 text-center max-w-xl">
        Untuk permintaan penghapusan konten (DMCA) atau laporan masalah, hubungi{" "}
        <a href={`mailto:${CONTACT_EMAIL}`} className="text-pink-400 underline hover:text-pink-300">
          {CONTACT_EMAIL}
        </a>{" "}
        ·{" "}
        <Link href="/dmca" className="underline hover:text-white">
          Kebijakan DMCA
        </Link>
      </p>
      <p className="text-sm text-gray-500">
        &copy; {new Date().getFullYear()} PRIMEBYTE STUDIO DIGITAL ·{" "}
        <span className="text-gray-400">anime.pbs.my.id</span>
      </p>
    </footer>
  );
};

export default Footer;
