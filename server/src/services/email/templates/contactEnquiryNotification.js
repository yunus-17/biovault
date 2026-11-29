// Contact enquiry email template – internal notification
export function buildContactEnquiryNotificationEmail(enquiry) {
  const subject = `New BIOVAULT Contact Enquiry – ${enquiry.enquiryReference}`;
  const html = `
    <p>Hello BIOVAULT Team,</p>
    <p>A new contact enquiry has been submitted via the website.</p>
    <table style="border-collapse: collapse; width: 100%; max-width: 600px;">
      <tr><td><strong>Reference:</strong></td><td>${enquiry.enquiryReference}</td></tr>
      <tr><td><strong>Name:</strong></td><td>${enquiry.fullName}</td></tr>
      <tr><td><strong>Email:</strong></td><td>${enquiry.email}</td></tr>
      <tr><td><strong>Phone:</strong></td><td>${enquiry.phone}</td></tr>
      <tr><td><strong>Institution:</strong></td><td>${enquiry.institution || '-'}</td></tr>
      <tr><td><strong>Subject:</strong></td><td>${enquiry.subject}<\/td><\/tr>
      <tr><td><strong>Message:</strong><\/td><td style="white-space: pre-wrap;">${enquiry.message}<\/td><\/tr>
    </table>
    <p>Best regards,<br/>BIOVAULT System</p>
  `;
  const text = `
New BIOVAULT Contact Enquiry – ${enquiry.enquiryReference}

Reference: ${enquiry.enquiryReference}
Name: ${enquiry.fullName}
Email: ${enquiry.email}
Phone: ${enquiry.phone}
Institution: ${enquiry.institution || '-'}
Subject: ${enquiry.subject}
Message:
${enquiry.message}
`; 
  return { subject, html, text };
}
