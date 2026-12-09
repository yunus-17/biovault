import React from 'react';
import { EMAIL, PHONE } from '../../siteConfig';

export default function TopBar() {
  return (
    <div className="top-bar bg-[#51375B] text-white py-1.5 text-xs sm:text-sm flex flex-wrap justify-between sm:justify-end items-center gap-x-4 gap-y-1 px-3 sm:px-4">
      <a
        href="https://wa.me/919180251502"
        className="hover:underline flex items-center gap-1 whitespace-nowrap"
        target="_blank"
        rel="noopener noreferrer"
      >
        <span>WhatsApp:</span> {PHONE || '+91 91802 51502'}
      </a>
      <a
        href={`mailto:${EMAIL || 'biovault26@gmail.com'}`}
        className="hover:underline break-all sm:break-normal"
      >
        {EMAIL || 'biovault26@gmail.com'}
      </a>
    </div>
  );
}
