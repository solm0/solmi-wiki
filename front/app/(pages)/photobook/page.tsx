import { Metadata } from "next";
import ToolBox from "../../component/hyperlink-map/ToolBox";

export const metadata: Metadata = {
  title: "Photobook",
  description: "사진집",
};

export default function PhotobookPage() {
  return <ToolBox />;
}
