# Random Loop — feature eligibility and age-policy decision record

**Last reviewed:** 28 December 2026  
**Scope:** India-first Staging release; this is an engineering policy record, not legal advice or legal sign-off.

## Current eligibility matrix

| Feature | Current implementation / gate | Release position |
|---|---|---|
| Ordinary login | Authentication is separate from age assurance. Staging login is allowlist-controlled. Public launch/signup remains held by the code-level launch blockers. | Keep authentication and social-feature eligibility separate. A successful login does not imply age verification. |
| Registration | Staging signup is separately allowlist-controlled. Contact verification proves control of an email/phone, not age. | Do not treat OTP or a self-declared DOB as independent age assurance. |
| Own basic profile | Authenticated user can edit basic profile fields such as username, optional public display name, bio and interests. Contact credentials remain private. Age group must not be self-edited to bypass cohort controls. | Basic profile editing does not itself require a stranger-discovery feature. Retain account ownership and contact privacy checks. |
| Friend Search | Staging tester allowlist and the independent-age-assurance guard apply to adult accounts during the launch hold. Search RPC is service-role-only, same-age, excludes self, guests, inactive/banned accounts, super-admins and blocked pairs. | Keep the API guard. Display-name matching is a prefix match over a public optional field; it does not expose contact data. |
| Friend Requests | Existing friend-request endpoints have the Staging tester/age-sensitive social guards and database checks for same-age relationships and blocking. | Only same-cohort relationships; never infer eligibility from login or email OTP. |
| Existing Friends list | Same age-sensitive Friends API guard during the launch hold. | Keep the guard until the feature policy has formal approval; a previously stored friendship is not proof of present eligibility. |
| Direct Messages | Accepted-friend only; same-age, active-account and bidirectional-block checks. Age-sensitive route guard remains active. | Preserve accepted-friend-only messaging and existing moderation. |
| Friends Audio/Video Calls | Accepted-friend only; call APIs verify accepted relationship and blocking. Browser WebRTC exists, but end-to-end current device verification is outstanding. | Preserve friend-only calling. A real call test also requires two eligible accounts, separate devices/profiles and working STUN/TURN credentials. |
| Random Text | Public stranger entry points return 410 SAFE_MODE_DISABLED; supporting database access is disabled. | Do not expose or activate. |
| Random Video | Public stranger video/matching entry points are disabled. | Do not expose or activate. |

## What the current 403 AGE_ASSURANCE_REQUIRED means

The current adult-account denial is enforced by a code-level production-launch policy while these blockers remain:

- AGE_ASSURANCE_PROVIDER_NOT_INTEGRATED
- TEEN_SAFETY_REVIEW_NOT_SIGNED_OFF
- PRIVACY_AND_JURISDICTION_REVIEW_NOT_SIGNED_OFF

An allowlisted Staging tester is not automatically age-verified. An adult self-declaration is not independent age assurance. Email or mobile OTP is contact control only. The current rule is therefore an internal release control; it should not be represented as proof that Indian law universally requires government-ID age verification before every private accepted-friend feature.

The current router also treats a declared teen cohort separately from an adult cohort. That implementation detail is not a legal approval of teen access. The final under-18 policy, including guardian-consent and safeguarding requirements, must be reviewed by qualified India counsel before any public feature eligibility is changed.

## India law and review points

1. The Digital Personal Data Protection Act, 2023 commencement notification G.S.R. 843(E), 13 November 2025 schedules the relevant core processing obligations and Sections 7–10 (including child-related obligations) for commencement 18 months later, 13 May 2027. Those provisions are not yet in force as of this record date. The deferred commencement does not remove the need to prepare for that date.
2. The Information Technology (Intermediary Guidelines and Digital Media Ethics Code) Rules, 2021 and amendments remain a separate due-diligence framework. The MeitY rules page lists an update dated 10 February 2026. Counsel must classify the service's intermediary role and advise on current duties.
3. NCPCR's proposed social-media and gaming guidance was still a consultation draft with comments invited through 20 January 2027. A draft is not a final binding rule.
4. UIDAI materials describe Aadhaar as voluntary, with informed consent and viable alternative identification means where applicable. Aadhaar should not be made the default age-check method without a specific, counsel-reviewed legal basis.

## Recommended low-friction policy direction

- Make account authentication and age eligibility separate concepts.
- Keep permanent account ID, unique username and optional public display name. Keep email/phone private and verify them only for account control and recovery.
- Ask for a one-time age declaration only to select a provisional age cohort. Never label it independently verified.
- If legal and safety review concludes a feature needs independent assurance, use a proportionate provider flow that returns only the minimum threshold result required by Random Loop. Prefer a threshold assertion and short-lived audit/reference identifier over storing raw selfie, ID document, DOB or biometric material.
- Offer a meaningful alternative path where legally required; do not make Aadhaar the only route.
- Define retention, false-accept/false-reject handling, appeal/recovery, vendor/subprocessor roles, deletion, breach response and independent tests before launch.
- Apply eligibility checks server-side on every sensitive API. A UI-only prompt is not a control.
- Do not enable stranger-to-stranger features as part of this Friends work.

## Approvals still required

This record does not replace written approval from:
- an India-qualified lawyer reviewing the actual user cohorts, feature flows, intermediary status, DPDP commencement preparation, consumer/payment terms and jurisdiction;
- the adult platform operator approving the selected age-assurance provider, data-processing terms, budget and retention schedule;
- an independent child-safety/privacy reviewer signing off teen safeguards, reporting/moderation escalation, age separation, consent, appeal and incident response.

Until those approvals are documented, retain the three launch blockers and do not convert self-declared age or OTP into age verification.
