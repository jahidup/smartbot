import './globals.css';

export const metadata = {
  title: 'Jahid AI — Admin',
  description: 'Jahid AI admin dashboard',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
