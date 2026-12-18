'use client';
import OnboardingStudio from '../staff/OnboardingStudio';

// Teacher Outreach → a conversation → "See their onboarding, step by step": the onboarding studio fixed to that teacher, in a pop-up
export function SeeOnboarding({ email, name = '' }) {
  return <OnboardingStudio initial={email} fixed nameHint={name} />;
}
