import "./globals.css";

export const metadata = {
  title: "ZBUK Loan Tracker",
  description: "A clear view of your loans and payments.",
  icons: {
    icon: "/zbuklogo.png",
  },
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
