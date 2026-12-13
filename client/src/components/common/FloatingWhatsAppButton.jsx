/**
 * Persistent floating WhatsApp action button stacked above OrderNowCTA.
 */
export default function FloatingWhatsAppButton() {
  return (
    <a
      href="https://wa.me/919180251502"
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Chat with BIOVAULT on WhatsApp"
      title="Chat on WhatsApp"
      className="persistent-whatsapp-cta"
    >
      <img
        src="/brand/WP.JPG"
        alt="Chat with BIOVAULT on WhatsApp"
        width="46"
        height="46"
        decoding="async"
      />
    </a>
  );
}
