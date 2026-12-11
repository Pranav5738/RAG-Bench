import "./globals.css";
import Navbar from "@/components/Navbar";

export const metadata = {
  title: "RAG-Bench",
  description: "Measure and compare retrieval-augmented generation experiments on the Asterion employee handbook.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        <Navbar />
        <main className="container">{children}</main>
      </body>
    </html>
  );
}