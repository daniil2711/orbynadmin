import { orders } from "@/data";
import EditForm from "./edit-form";

export function generateStaticParams() {
  return orders.map((o) => ({ id: o.id.replace("#", "") }));
}

export default function EditPage() {
  return <EditForm />;
}
