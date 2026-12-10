import { useState } from 'react';
import '../../components/landing/landing.css';
import { Header } from '../../components/landing/Header';
import { Hero, type Audience } from '../../components/landing/Hero';
import { Modules } from '../../components/landing/Modules';
import { Explorer } from '../../components/landing/Explorer';
import { Workflow } from '../../components/landing/Workflow';
import { DemoSelector } from '../../components/landing/DemoSelector';
import { Consultation } from '../../components/landing/Consultation';
import { Footer } from '../../components/landing/Footer';

/** Figma 400:23092 — "01b — LANDING · FINAL FULL PAGE" (Light/Dark × VI/EN from one tree). */
export function LandingPage() {
  const [audience, setAudience] = useState<Audience>('business');
  const contact = () => {
    const el = document.getElementById('demo-booking');
    el?.scrollIntoView({ behavior: 'smooth' });
    window.setTimeout(() => (document.getElementById('cs-fullName') as HTMLInputElement | null)?.focus({ preventScroll: true }), 600);
  };
  return (
    <div className="lp">
      <a className="skip" href="#explorer">Bỏ qua tới nội dung</a>
      <Header onContact={contact} />
      <main>
        <Hero audience={audience} setAudience={setAudience} onContact={contact} />
        <Modules />
        <Explorer id="explorer" eyebrow="Khám phá sản phẩm" title={"Chọn một ứng dụng.\nXem nó vận hành thế nào."} initialAudience="business" initialTab="crm" onContact={contact} />
        <Workflow kind="business" />
        <Explorer id="ai" eyebrow="AI & Tự động hoá" title={"AI chuẩn bị.\nCon người quyết định."} initialAudience="business" initialTab="ai" onContact={contact} />
        <Explorer id="explorer-edu" eyebrow="Khám phá sản phẩm" title={"Tuyển sinh trên một luồng.\nTừ thắc mắc đến hồ sơ."} initialAudience="education" initialTab="dash" onContact={contact} />
        <Workflow kind="education" />
        <DemoSelector onContact={contact} />
        <Consultation audience={audience} setAudience={setAudience} />
      </main>
      <Footer onContact={contact} />
    </div>
  );
}
