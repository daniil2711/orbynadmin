import { productList } from "@/data";
import EditForm from "./edit-form";

export function generateStaticParams() {
  return productList.map((p) => ({ id: p.id }));
}

export default function EditPage() {
  return <EditForm />;
}
