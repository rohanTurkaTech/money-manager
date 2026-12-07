export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-950 text-white p-4">
      <div className="w-full max-w-md bg-gray-900 border border-gray-800 rounded-2xl p-8 shadow-xl">
        <div className="text-center mb-6">
          <h1 className="text-2xl font-bold text-emerald-400">Money Manager</h1>
          <p className="text-sm text-gray-400 mt-1">Manage your finances smartly</p>
        </div>
        {children}
      </div>
    </div>
  );
}