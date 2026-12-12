"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createUserWithEmailAndPassword, updateProfile, signInWithPopup, GoogleAuthProvider } from "firebase/auth";
import { doc, setDoc, serverTimestamp } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";

const ArrowIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 12h14M13 6l6 6-6 6" />
  </svg>
);

const GoogleIcon = () => (
  <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
    <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4.1 7.1-10.1 7.1-17.5z" />
    <path fill="#FBBC05" d="M10.5 28.7c-.5-1.4-.8-3-.8-4.7s.3-3.2.8-4.7l-7.9-6.1C1 16.4 0 20.1 0 24s1 7.6 2.6 10.8l7.9-6.1z" />
    <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.8 2.3-8.4 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z" />
  </svg>
);

const CalendarLogo = () => (
  <svg width="38" height="38" viewBox="0 0 40 40" fill="none" stroke="#5b4585" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="5" y="8" width="30" height="27" rx="5" />
    <path d="M5 16h30M13 4v7M27 4v7" />
    <path d="m14 26 4 4 8-8" />
  </svg>
);

export default function SignupPage() {
  const router = useRouter();
  const [form, setForm] = useState({ name: "", email: "", password: "", confirm: "" });
  const [agree, setAgree] = useState(false);
  const [error, setError] = useState("");
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.name.trim() || !form.email.trim() || !form.password || !form.confirm) {
      return setError("Please fill in all the fields.");
    }
    if (!/^\S+@\S+\.\S+$/.test(form.email)) return setError("Please enter a valid email address.");
    if (form.password.length < 6) return setError("Password must be at least 6 characters.");
    if (form.password !== form.confirm) return setError("Passwords do not match.");
    if (!agree) return setError("Please agree to the Terms and Privacy Policy.");

    try {
      setError("");
      const cred = await createUserWithEmailAndPassword(auth, form.email.trim(), form.password);
      await updateProfile(cred.user, { displayName: form.name.trim() });
      await setDoc(doc(db, "users", cred.user.uid), {
        name: form.name.trim(),
        email: form.email.trim(),
        createdAt: serverTimestamp(),
      });
      // New account = fresh start, so the welcome screen shows
      localStorage.removeItem("tm_tasks");
      localStorage.removeItem("tm_welcome_seen");
      router.push("/dashboard");
    } catch (err) {
      if (err.code === "auth/email-already-in-use") setError("That email is already registered. Try logging in.");
      else if (err.code === "auth/invalid-email") setError("Please enter a valid email address.");
      else if (err.code === "auth/weak-password") setError("Password must be at least 6 characters.");
      else setError(`Something went wrong (${err.code})`);
    }
  };

  const handleGoogle = async () => {
    try {
      setError("");
      const result = await signInWithPopup(auth, new GoogleAuthProvider());
      await setDoc(
        doc(db, "users", result.user.uid),
        { name: result.user.displayName || "", email: result.user.email, createdAt: serverTimestamp() },
        { merge: true }
      );
      router.push("/dashboard");
    } catch (err) {
      if (err.code !== "auth/popup-closed-by-user") setError("Google sign-up failed. Please try again.");
    }
  };

  return (
    <div className="page">
      <div className="blob blob-peach" />
      <div className="blob blob-lilac-2" />
      <div className="blob blob-lilac" />

      <div className="stage">
        <header className="header">
          <div className="brand">
            <CalendarLogo />
            <div>
              <div className="brand-name">TaskManager</div>
              <div className="brand-tag">Your personal student planner</div>
            </div>
          </div>
          <div className="signup-wrap">
            <span>Already have an account?</span>
            <Link href="/" className="signup-btn">Log In <ArrowIcon /></Link>
          </div>
        </header>

        <main className="main">
          <section className="hero su-hero">
            <h1>
              Join. Plan.
              <br />
              <span className="su-line2">Get things done.</span>
            </h1>
            <p>Create your free account and keep every subject, deadline and task in one place.</p>

            <div className="feats">
              <div className="feat">
                <svg viewBox="0 0 40 40" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="20" cy="20" r="15" /><path d="m13 20.5l5 5 9-10" /></svg>
                Track tasks with deadlines
              </div>
              <div className="feat">
                <svg viewBox="0 0 40 40" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="6" y="6" width="28" height="28" rx="5" /></svg>
                Organize work by subject
              </div>
              <div className="feat">
                <svg viewBox="0 0 40 40" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="20" cy="20" r="15" /><path d="M20 10v10l7 4" /></svg>
                See what&apos;s pending at a glance
              </div>
            </div>

            <Link href="/" className="back">Back</Link>
          </section>

          <section className="card-wrap">
            <form className="card su-card" onSubmit={handleSubmit} noValidate>
              <svg className="card-star" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3 6.1 20.6l1.3-6.6L2.5 9.4l6.6-.8L12 2.5z" fill="#fff04d" stroke="#e0c800" strokeWidth="1" strokeLinejoin="round" />
              </svg>
              <h2>Create Account</h2>
              <p className="sub">Sign up to start managing your task.</p>

              <div className="su-field">
                <label htmlFor="name">Full Name</label>
                <input id="name" value={form.name} onChange={set("name")} autoComplete="name" />
              </div>
              <div className="su-field">
                <label htmlFor="email">Email Address</label>
                <input id="email" type="email" value={form.email} onChange={set("email")} autoComplete="email" />
              </div>
              <div className="su-field">
                <label htmlFor="password">Password</label>
                <input id="password" type="password" value={form.password} onChange={set("password")} autoComplete="new-password" />
              </div>
              <div className="su-field">
                <label htmlFor="confirm">Confirm Password</label>
                <input id="confirm" type="password" value={form.confirm} onChange={set("confirm")} autoComplete="new-password" />
              </div>

              <label className="su-check">
                <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
                I agree to the Terms and Privacy Policy
              </label>

              {error && <p className="error">{error}</p>}

              <button type="submit" className="login-btn">
                Create Account <ArrowIcon />
              </button>

              <div className="divider">Or</div>

              <button type="button" className="google-btn" onClick={handleGoogle}>
                <GoogleIcon />
                Continue with Google
              </button>
            </form>
          </section>
        </main>
      </div>
    </div>
  );
}
