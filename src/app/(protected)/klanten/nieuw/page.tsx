import { Card } from "@/components/ui";
import { createCustomerAction } from "../actions";
import { CustomerForm } from "../customer-forms";

export default function NewCustomerPage() {
  return (
    <div className="max-w-xl space-y-6">
      <h1 className="text-2xl font-semibold">Nieuwe klant</h1>
      <Card>
        <CustomerForm
          action={createCustomerAction}
          submitLabel="Klant aanmaken"
          cancelHref="/klanten"
        />
      </Card>
    </div>
  );
}
