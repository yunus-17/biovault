import React from 'react';

export default function ContactCard({ type, label, value, href, description, actionText }) {
  const isEmail = type === 'email';
  const defaultActionText = isEmail ? 'Connect via Email' : 'Chat on WhatsApp';
  const actionLabel = actionText || defaultActionText;

  const handleActionClick = () => {
    if (isEmail && href) {
      window.location.href = href;
    }
  };

  return (
    <div className="group relative flex flex-col justify-between p-6 sm:p-8 rounded-2xl border border-[#AE9ABB]/25 bg-[#51375B]/20 hover:bg-[#51375B]/30 hover:border-[#AE9ABB]/50 transition-all duration-300 shadow-lg text-[#F5F2F8]">
      <div>
        <div className="flex items-center justify-between mb-5">
          <div className="w-12 h-12 rounded-xl border border-[#AE9ABB]/25 bg-[#060409]/60 flex items-center justify-center text-[#768340] group-hover:scale-105 transition-transform duration-200">
            {isEmail ? (
              <svg
                className="w-6 h-6"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
                strokeWidth="1.75"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M21.75 6.75v10.5a2.25 2.25 0 01-2.25 2.25h-15a2.25 2.25 0 01-2.25-2.25V6.75m19.5 0A2.25 2.25 0 0019.5 4.5h-15a2.25 2.25 0 00-2.25 2.25m19.5 0v.243a2.25 2.25 0 01-1.07 1.916l-7.5 4.615a2.25 2.25 0 01-2.36 0L3.32 8.91a2.25 2.25 0 01-1.07-1.916V6.75"
                />
              </svg>
            ) : (
              <svg
                className="w-6 h-6"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
                strokeWidth="1.75"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M8.625 12a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0H8.25m4.125 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0H12m4.125 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0h-.375M21 12c0 4.556-4.03 8.25-9 8.25a9.764 9.764 0 01-2.555-.337A5.972 5.972 0 015.41 20.97a5.969 5.969 0 01-.474-.065 4.48 4.48 0 00.978-2.025c.09-.457-.133-.901-.467-1.226C3.93 16.178 3 14.189 3 12c0-4.556 4.03-8.25 9-8.25s9 3.694 9 8.25z"
                />
              </svg>
            )}
          </div>
          <a
            href={href}
            target={isEmail ? undefined : '_blank'}
            rel={isEmail ? undefined : 'noopener noreferrer'}
            onClick={handleActionClick}
            className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 bg-[#AE9ABB]/10 hover:bg-[#AE9ABB]/20 text-xs uppercase tracking-wider text-[#AE9ABB] hover:text-white font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-[#768340]"
          >
            <span>{actionLabel}</span>
            <span aria-hidden="true">&rarr;</span>
          </a>
        </div>

        <p className="text-xs uppercase tracking-[0.18em] text-[#AE9ABB] font-semibold mb-1">
          {label}
        </p>
        <p className="font-serif text-xl sm:text-2xl font-bold text-[#F5F2F8] break-all">
          <a
            href={href}
            target={isEmail ? undefined : '_blank'}
            rel={isEmail ? undefined : 'noopener noreferrer'}
            onClick={handleActionClick}
            className="hover:underline hover:text-white transition-colors"
          >
            {value}
          </a>
        </p>
        {description && (
          <p className="mt-2 text-xs text-[#F5F2F8]/70 leading-relaxed">
            {description}
          </p>
        )}
      </div>

      <div className="mt-6 pt-4 border-t border-[#AE9ABB]/15 flex items-center justify-between">
        <a
          href={href}
          target={isEmail ? undefined : '_blank'}
          rel={isEmail ? undefined : 'noopener noreferrer'}
          onClick={handleActionClick}
          className="inline-flex items-center gap-2 rounded-full bg-[#768340] px-5 py-2.5 text-xs font-bold text-[#060409] hover:brightness-110 transition-all focus:outline-none focus:ring-2 focus:ring-[#AE9ABB]"
        >
          <span>{actionLabel}</span>
          <span aria-hidden="true">&rarr;</span>
        </a>
      </div>
    </div>
  );
}
