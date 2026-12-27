import { TransactionsWorkspace } from "@/components/TransactionsWorkspace";

export default async function AddTransactionPage({
  searchParams,
}: {
  searchParams: Promise<{ edit?: string | string[] }>;
}) {
  const params = await searchParams;
  const editId = typeof params.edit === "string" ? params.edit : undefined;
  return <TransactionsWorkspace view="add" editId={editId} />;
}
