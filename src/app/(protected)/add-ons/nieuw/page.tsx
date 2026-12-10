import { Card } from "@/components/ui";
import { createAddOnAction } from "../actions";
import { AddOnForm } from "../add-on-forms";

export default function NewAddOnPage() {
  return (
    <div className="max-w-xl space-y-6">
      <h1 className="text-2xl font-semibold">Nieuwe add-on</h1>
      <Card>
        <AddOnForm action={createAddOnAction} submitLabel="Add-on aanmaken" cancelHref="/add-ons" />
      </Card>
    </div>
  );
}
