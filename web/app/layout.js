import "./globals.css";

export const metadata = {
  title: "Loan Tracker",
  description: "A clear view of your loans and payments.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
