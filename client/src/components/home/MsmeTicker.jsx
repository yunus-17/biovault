const MSME_ANNOUNCEMENT =
  'Registered under the Ministry of Micro, Small and Medium Enterprises, Government of India.';

const REPEAT_ITEMS = [0, 1, 2, 3];

function TickerGroup({ ariaHidden = false }) {
  return (
    <div className="msme-ticker__group" aria-hidden={ariaHidden || undefined}>
      {REPEAT_ITEMS.map((index) => (
        <span
          key={index}
          className="msme-ticker__item"
          aria-hidden={!ariaHidden && index > 0 ? true : undefined}
        >
          <span className="msme-ticker__dot" aria-hidden="true" />
          <span>{MSME_ANNOUNCEMENT}</span>
        </span>
      ))}
    </div>
  );
}

export default function MsmeTicker() {
  return (
    <div
      className="msme-ticker"
      role="region"
      aria-label="MSME registration announcement"
    >
      <div className="msme-ticker__viewport">
        <div className="msme-ticker__track">
          <TickerGroup />
          <TickerGroup ariaHidden />
        </div>
      </div>
    </div>
  );
}
