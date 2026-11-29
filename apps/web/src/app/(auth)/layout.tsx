export default function AuthLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className="min-h-dvh w-full bg-[#F7F3E9] text-[#202725]">
      {children}
    </div>
  );
}
