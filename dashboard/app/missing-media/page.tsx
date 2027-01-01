import { redirect } from "next/navigation";

export default function MissingMediaPage() {
  redirect("/media/issues");
}
