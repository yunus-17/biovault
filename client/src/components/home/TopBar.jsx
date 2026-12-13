import React from 'react';
import { EMAIL } from '../../siteConfig';

export default function TopBar() {
  const emailAddress = EMAIL || 'biovault26@gmail.com';

  return (
    <div className="top-bar bg-[#51375B] text-white py-1.5 border-b border-[#AE9ABB]/15">
      <div className="top-bar__inner">
        <div className="top-bar__brand-contact">
          <a
            href="https://wa.me/919180251502"
            target="_blank"
            rel="noopener noreferrer"
            title="Chat with BIOVAULT on WhatsApp"
            aria-label="Chat with BIOVAULT on WhatsApp"
            className="inline-flex items-center justify-center w-7 h-7 sm:w-8 sm:h-8 rounded-full border border-[#AE9ABB]/45 bg-[#060409]/25 text-[#F5F2F8] hover:border-[#F5F2F8] hover:bg-[#F5F2F8]/15 hover:scale-105 transition-all flex-shrink-0"
          >
            <svg
              className="w-4 h-4"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M4.6 16.2A8.5 8.5 0 1 1 7.8 19.4L3.8 20.3Z"
                stroke="currentColor"
                strokeWidth="1.9"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                fill="currentColor"
                d="M15.4 13.7c-.2-.1-1.3-.6-1.5-.7-.2-.1-.3-.1-.5.1-.1.2-.5.7-.7.8-.1.2-.3.2-.5.1-.3-.1-1.1-.4-2.1-1.3-.8-.7-1.3-1.5-1.4-1.8-.2-.2 0-.4.1-.5.1-.1.2-.3.4-.4.1-.1.2-.2.2-.4.1-.1 0-.3 0-.4-.1-.1-.5-1.2-.7-1.7-.2-.4-.4-.4-.5-.4h-.4c-.2 0-.4.1-.6.3-.2.2-.8.8-.8 1.9 0 1.1.8 2.2.9 2.3.1.2 1.6 2.5 3.9 3.5.5.2 1 .4 1.3.5.5.2 1 .1 1.4.1.4-.1 1.3-.5 1.5-1.1.2-.5.2-1 .1-1.1-.1-.1-.2-.2-.5-.3Z"
              />
            </svg>
          </a>
        </div>
        <a
          href={`mailto:${emailAddress}`}
          title={`Email BIOVAULT (${emailAddress})`}
          aria-label={`Email BIOVAULT at ${emailAddress}`}
          className="inline-flex items-center justify-center w-7 h-7 sm:w-8 sm:h-8 rounded-full border border-[#AE9ABB]/45 bg-[#060409]/25 text-[#F5F2F8] hover:border-[#F5F2F8] hover:bg-[#F5F2F8]/15 hover:scale-105 transition-all flex-shrink-0"
        >
          <svg
            className="w-4 h-4"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <rect x="3" y="5" width="18" height="14" rx="2" />
            <path d="m3 7 9 6 9-6" />
          </svg>
        </a>
      </div>
    </div>
  );
}
