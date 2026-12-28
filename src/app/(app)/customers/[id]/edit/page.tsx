import { customers } from "@/data";
import EditForm from "./edit-form";

export function generateStaticParams() {
  return customers.map((c) => ({ id: c.id }));
}

export default function EditPage() {
  return <EditForm />;
}
