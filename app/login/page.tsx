import { ArrowLeft, Fingerprint, ArrowRight } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getAdminSession } from "@/lib/auth";

type LoginPageProps = {
  searchParams: Promise<{
    error?: string;
  }>;
};

export default async function LoginPage({ searchParams }: LoginPageProps) {
  if (await getAdminSession()) {
    redirect("/admin");
  }
  const params = await searchParams;
  const errorMessage = params.error ? "Sign-in could not be completed. Please try again." : null;

  return (
    <main className="access-page">
      <Link className="login-back" href="/">
        <ArrowLeft size={17} />
        Back to Gallery
      </Link>
      <div className="access-card">
        <section className="access-copy" aria-labelledby="login-heading">
          <div className="access-brand">
            <Image alt="" height={38} width={38} src="/brand/ai-art-hub-logo.png" />
            AI Image Hub
          </div>
          <h1 id="login-heading" className="welcome">Welcome Back</h1>
          <p className="intro">Sign in to manage your gallery.</p>
          {errorMessage ? <p role="alert" className="error-text">{errorMessage}</p> : null}
          <Link className="button primary login-submit" href="/auth/login" prefetch={false}>
            <Fingerprint size={20} aria-hidden="true" />
            Sign In
            <ArrowRight size={20} aria-hidden="true" />
          </Link>
        </section>
      </div>
    </main>
  );
}
