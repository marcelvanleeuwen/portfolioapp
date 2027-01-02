import Image from "next/image";
import icon from "@/app/icon.svg";

/** The icon of the app next to its name, so the picture itself has no text for screen readers. */
export function Logo({ size = 24 }: { size?: number }) {
  return <Image src={icon} alt="" width={size} height={size} />;
}
