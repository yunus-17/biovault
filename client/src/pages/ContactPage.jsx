import { useEffect } from 'react';
import HomeHeader from '../components/home/HomeHeader.jsx';
import Footer from '../components/home/Footer.jsx';
import ContactCard from '../components/contact/ContactCard.jsx';
import ContactForm from '../components/contact/ContactForm.jsx';
import '../styles/contact.css';

export default function ContactPage() {
  useEffect(() => {
    document.title = 'Contact BIOVAULT — Microbial Culture Banking & Research Solutions';
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, []);

  return (
    <div className="min-h-screen bg-[#060409] text-[#F5F2F8] flex flex-col">
      <HomeHeader />

      {/* Hero Section */}
      <section
        className="contact-hero-gradient relative pt-16 pb-14 md:pt-24 md:pb-20 border-b border-[#AE9ABB]/15"
        aria-labelledby="contact-hero-heading"
      >
        <div className="w-[min(100%-2.5rem,1440px)] mx-auto text-center">
          <p className="text-xs font-bold uppercase tracking-[0.24em] text-[#AE9ABB] mb-4">
            BIOVAULT / CONTACT
          </p>
          <h1
            id="contact-hero-heading"
            className="font-serif text-4xl sm:text-5xl md:text-6xl font-semibold leading-tight text-[#F5F2F8] mb-6"
          >
            Let's Start a Conversation
          </h1>
          <p className="max-w-2xl mx-auto text-base md:text-lg text-[#F5F2F8]/80 leading-relaxed font-sans">
            Have a research requirement, microbial identification enquiry or preservation project in mind? Connect with BIOVAULT and let's explore how we can support your work.
          </p>
        </div>
      </section>

      {/* Direct Contact Options (Cards) */}
      <section
        className="py-12 md:py-16 bg-[#060409]"
        aria-label="Direct Contact Channels"
      >
        <div className="w-[min(100%-2.5rem,1440px)] mx-auto">
          <div className="text-center max-w-xl mx-auto mb-10">
            <span className="text-xs font-bold uppercase tracking-[0.2em] text-[#768340] block mb-2">
              Reach Out Directly
            </span>
            <h2 className="font-serif text-2xl sm:text-3xl font-semibold text-[#F5F2F8]">
              Confirmed Channels
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-4xl mx-auto">
            <ContactCard
              type="email"
              label="Official Email"
              value="biovault26@gmail.com"
              href="mailto:biovault26@gmail.com"
              actionText="Connect via Email"
              description="Official correspondence, research collaboration requests, and strain acquisition enquiries."
            />
            <ContactCard
              type="whatsapp"
              label="WhatsApp Direct"
              value="+91 91802 51502"
              href="https://wa.me/919180251502"
              actionText="Chat on WhatsApp"
              description="Instant chat messaging for rapid inquiries, service timelines, and lab logistics."
            />
          </div>
        </div>
      </section>

      {/* Contact Form Section */}
      <section
        className="py-12 md:py-20 bg-[#060409]/95 border-t border-[#AE9ABB]/15 flex-grow"
        aria-labelledby="contact-form-heading"
      >
        <div className="w-[min(100%-2.5rem,1440px)] mx-auto">
          <div className="text-center max-w-xl mx-auto mb-10 sm:mb-12">
            <span className="text-xs font-bold uppercase tracking-[0.2em] text-[#AE9ABB] block mb-2">
              Send an Enquiry
            </span>
            <h2
              id="contact-form-heading"
              className="font-serif text-3xl sm:text-4xl font-semibold text-[#F5F2F8] mb-3"
            >
              Send Us a Message
            </h2>
            <p className="text-sm md:text-base text-[#F5F2F8]/75 leading-relaxed">
              Submit your project specifications or research inquiries below. Our scientific team will review and reply with details.
            </p>
          </div>

          <ContactForm />
        </div>
      </section>

      <Footer />
    </div>
  );
}
