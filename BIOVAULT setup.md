### ***BIOVAULT SECRET CREDENTIALS***

32147

# **SUBABASE CREDENTIALS**

published key - sb\_publishable\_Vzdy7jOl8lx1nJyiiK4EuQ\_WxT3\_8S1

project url - SUPABASE\_URL=https://vmzzwwqnnlkvjbikfzoe.supabase.co

supabase secret API key - sb\_secret\_uWjCl5W4TUioDtIJfPxDQQ\_FTwZIXGf

***mail - biovault26@gmail.com***

***pass - AJAy@052111***



# **Admin dashboard password**

*username - biovault*

*pass -ankitha9486*



# **RESEND**

resend api key - re\_2ywAJiLi\_2nDqodVUTKreYUKjky4mdQZu



# **MONGO DB**

CONNECTION STRING - mongodb+srv://ankitham2006\_db\_user:2oO1dAiScMdnHIqv@cluster0.vpwj1s1.mongodb.net/



mongo db password for bio vault

***user name - ankitham2006\_db\_user***

***password - 2oO1dAiScMdnHIqv***



# **REGARDING MAIL YOU SHOULD KNOW**



EMAIL NAME - BIOVAULT SMTP

EMAIL APP PASSWORD - efer hdao oodr eyhu

PER DAY ONLY 500 MAILS

google script

property - BIOVAULT\_API\_TOKEN

value - 7e81699221fb4311ae69131716f4fbdb4ded3afc55f648cb8dcb9d2e4b5d7c17



web app url - https://script.google.com/macros/s/AKfycbyY1RKnMrc74F6HMp-gGuWsEHyk5zFtdokfPzRRgytZqDEdfI7siQBusBh99tkrXsZ0UQ/exec



deployment id - AKfycbyY1RKnMrc74F6HMp-gGuWsEHyk5zFtdokfPzRRgytZqDEdfI7siQBusBh99tkrXsZ0UQ



https://script.google.com/macros/s/AKfycbyY1RKnMrc74F6HMp-gGuWsEHyk5zFtdokfPzRRgytZqDEdfI7siQBusBh99tkrXsZ0UQ/exec



https://script.google.com/macros/s/AKfycbyY1RKnMrc74F6HMp-gGuWsEHyk5zFtdokfPzRRgytZqDEdfI7siQBusBh99tkrXsZ0UQ/exec



# **WEEKLY MAINTNENCE REPORT**



Yes bro! That's actually a sensible approach while BIOVAULT is running on free hosting. We can create a weekly maintenance routine so that you regularly verify the website, keep the services active where possible, and catch problems before the client reports them.



One important correction, though: don't create fake customers, fake bookings or fake business activity just to keep Supabase or MongoDB active. That pollutes the client's real business records and analytics. We can use legitimate test records instead, clearly marked as test data, or perform non-destructive health checks.



Here's the routine I'd follow.

BIOVAULT weekly maintenance checklist

1\. Weekly checks — every Sunday

Website availability

Manual



1\. Open https://biovault-phi.vercel.app in an incognito window.

2\. Visit Home, About, Services, Gallery and Contact.

3\. Refresh each page directly to check React routing.

4\. Check whether images, animations and fonts load.

5\. Open the booking form and check that validation works. Don't submit a fake customer enquiry.

6\. Check the WhatsApp button and email/contact links.



Backend availability

1\. Open https://biovault-e3cg.onrender.com/api/health.

2\. Confirm it returns a healthy status and database readiness.

3\. Check UptimeRobot for downtime alerts and response-time issues.



2\. Supabase — weekly storage check

You suggested uploading one image every week. We can use a dedicated maintenance-test image, rather than pretending it's a real gallery image.



# **HOSTING INFORMATION**

**FRONTEND ON - Vercel**

**Backend on - Render**

**hybrid domain name - www.biovault.co.in**



# **HOSTINGER**

It is hosted and the login credentials belong to yunus

mail - mohammedyunus7010@gmail.com









# **MAINTANANCE**



Suggested procedure:

1\. Prepare one small, harmless test image.

2\. Upload it to a dedicated maintenance-tests folder or bucket.

3\. Verify that the upload succeeds.

4\. Verify that the file can be retrieved.

5\. Delete the test image after verification, if appropriate.

However, an upload to Supabase Storage is not a guaranteed way to prevent the Supabase database project from pausing. We should monitor its actual project activity and pause status rather than rely on this routine.

3\. MongoDB Atlas — weekly database check

Every week:

1\. Open MongoDB Atlas.

2\. Check whether your cluster is running or paused.

3\. Check database metrics and connection activity.

4\. Verify that the backend health endpoint reports database connectivity.

5\. Check that your important collections still exist:

&#x20;  - Admin users

&#x20;  - Bookings / enquiries

&#x20;  - Services

&#x20;  - Gallery metadata, if stored in MongoDB

Don't add a fake customer every week.



Instead, use one of these approaches:

\- Preferred: create a separate test environment with test records.

\- If testing production is unavoidable: use a clearly marked TEST record, ensure it cannot trigger real emails or client notifications, and remove it after testing.

Also, take periodic backups of important MongoDB data. A database being active is not the same as having a backup.

4\. Monthly maintenance

Once a month, do these checks:

\- \[ ] Test an actual admin login and logout.

\- \[ ] Check that admin dashboard data loads.

\- \[ ] Verify booking/enquiry submission using a controlled test.

\- \[ ] Check email delivery using a designated test recipient.

\- \[ ] Check Supabase image retrieval.

\- \[ ] Check MongoDB Atlas backup status.

\- \[ ] Review Render logs for errors.

\- \[ ] Review Vercel deployment status.

\- \[ ] Check UptimeRobot's monthly uptime report.

5\. Your BIOVAULT maintenance calendar

Weekly routine

Approximately 15–25 minutes per week

This week's progress



0/7







\[ ] Open the website and test all public pages

\[ ] Check mobile responsiveness

\[ ] Check Render API health and database readiness

\[ ] Review UptimeRobot alerts

\[ ] Check Supabase project status and storage retrieval

\[ ] Check MongoDB cluster status and connections

\[ ] Verify one controlled test workflow if needed

Reset for next week

6\. One important thing: manual checks versus automatic monitoring

Activity	What it helps with

UptimeRobot every 5 minutes	Render availability / reducing idle sleep

Weekly website visit	Finding frontend problems

Weekly database check	Finding paused clusters and connection issues

Monthly backup review	Data protection

Supabase test upload	Checking storage functionality, not guaranteed anti-pause protection



My recommendation: keep UptimeRobot running, perform the weekly routine, and don't manufacture business data to keep free services active.



One additional improvement I'd make: create a small internal BIOVAULT maintenance checklist document with the service URLs, what to verify, expected responses and recovery steps. That way, even if you don't personally maintain the website later, the client or another developer can follow it.

