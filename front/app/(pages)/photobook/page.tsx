import type { Metadata } from "next";
import Photobook from "./Photobook";

export const metadata: Metadata = {
  title: "Photobook",
  description: "색으로 탐색하는 여행 사진집",
};

export default function PhotobookPage() {
  return <Photobook />;
}
