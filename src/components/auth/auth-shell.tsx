import Image from "next/image";
import type { ReactNode } from "react";
import { Logo } from "@/components/brand";
import { PHOTOS, sized } from "@/components/photos";
import s from "./auth.module.css";

type Photo = (typeof PHOTOS)[keyof typeof PHOTOS];

/** Split auth layout: photo panel with a short line of copy, form on the right. */
export default function AuthShell({
  photo,
  caption,
  children,
}: {
  photo: Photo;
  caption: string;
  children: ReactNode;
}) {
  return (
    <div className={s.shell}>
      <aside className={s.panel}>
        <Image src={sized(photo.src, 1400)} alt={photo.alt} fill unoptimized loading="eager" fetchPriority="high" className={s.panelImg} />
        <div className={s.panelShade} aria-hidden="true" />
        <div className={s.panelTop}>
          <Logo tone="light" />
        </div>
        <p className={s.caption}>{caption}</p>
      </aside>
      <main className={s.main}>
        <div className={s.mobileLogo}>
          <Logo />
        </div>
        <div className={s.formWrap}>{children}</div>
      </main>
    </div>
  );
}
