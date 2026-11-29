import React from 'react';
import { EMAIL, PHONE } from '../../siteConfig';

export default function TopBar() {
  return (
    <div className="top-bar bg-[#51375B] text-white py-1 text-sm flex justify-end items-center space-x-4 px-4">
      <a
        href="https://wa.me/919180251502"
        className="hover:underline flex items-center gap-1"
        target="_blank"
        rel="noopener noreferrer"
      >
        <span>WhatsApp:</span> {PHONE || '+91 91802 51502'}
      </a>
      <a
        href={`mailto:${EMAIL || 'biovault26@gmail.com'}`}
        className="hover:underline"
        onClick={() => {
          window.location.href = `mailto:${EMAIL || 'biovault26@gmail.com'}`;
        }}
      >
        {EMAIL || 'biovault26@gmail.com'}
      </a>
    </div>
  );
}
