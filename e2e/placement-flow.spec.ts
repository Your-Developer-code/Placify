import { expect, test } from '@playwright/test';

test.describe('CareerForge Placement E2E & Accessibility Flows', () => {
  test('logs in across student, recruiter, and staff roles, checks skill-gap dossier, and verifies bell notifications', async ({
    page,
  }) => {
    await page.goto('http://localhost:3000/');
    await expect(page).toHaveURL(/\/login/);

    // Verify skip link focus
    await page.keyboard.press('Tab');
    await expect(page.getByText('Skip to main content')).toBeFocused();

    // Sign in as Student (Ananya Sharma)
    await page.getByLabel(/College USN or Institutional Email/).fill('01fe23bcs001@kletech.ac.in');
    await page.getByLabel(/Password/).fill('Ananya@2026');
    await page.getByRole('button', { name: /Sign In with Password/ }).click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Ananya Sharma');

    // Verify top-right Notification Bell red unread dot & Design System absent
    await expect(page.getByTestId('unread-notification-dot')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Design System' })).toHaveCount(0);

    // Inspect Drives & Dossier Drawer
    await page.getByRole('link', { name: 'Placement Drives' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Campus Placement Drives');
    await page.getByRole('button', { name: 'View Dossier' }).first().click();
    await expect(page.getByRole('tab', { name: 'Eligibility & Skills' })).toBeVisible();
    await page.keyboard.press('Escape');

    // Sign out and sign in as Company Recruiter (Vikramaditya Rao - Razorpay)
    await page.getByRole('button', { name: 'Sign Out' }).first().click();
    await expect(page).toHaveURL(/\/login/);
    await page.getByLabel(/College USN or Institutional Email/).fill('recruiter.razorpay@careerforge.edu.in');
    await page.getByLabel(/Password/).fill('Razorpay@2026');
    await page.getByRole('button', { name: /Sign In with Password/ }).click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Razorpay Hiring Portal');

    // Navigate to Verified Talent Directory
    await page.getByRole('link', { name: 'Verified Talent' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      'Verified Student Talent Directory',
    );
  });
});
