import React from 'react';
import { LINKEDIN_URL, EMAIL } from '../../siteConfig';

export default function TopBar() {
  return (
    <div className="top-bar bg-[#51375B] text-white py-1 text-sm flex justify-end items-center space-x-4 px-4">
      <a href={LINKEDIN_URL} className="hover:underline" target="_blank" rel="noopener noreferrer">
        LinkedIn
      </a>
      <a href={`mailto:${EMAIL}`} className="hover:underline">
        {EMAIL}
      </a>
    </div>
  );
}
