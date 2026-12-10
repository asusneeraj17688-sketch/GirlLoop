# Random Loop — age-assurance decision record

**Review date:** 10 December 2026  
**Product:** Random Loop — Guest-first social discovery, random text and video  
**Status:** Research recommendation only. No provider selected, purchased, contracted or integrated.

## Executive decision

Do not treat one-time self-declaration or date-of-birth entry as independent proof of age. They are useful low-friction declarations, but they do not establish that the declared age is true.

There is no source reviewed here that establishes a universal rule requiring every Indian social app to buy a third-party age-verification subscription. The Indian DPDP framework is more specific: it addresses processing children's personal data and verifiable parental consent. The operative date matters. The DPDP Rules were notified on 13 November 2025; Rules 3, 5–16, 22 and 23 commence eighteen months after publication, i.e. 13 May 2027. Rule 10 concerns verifiable parental consent before processing a child's personal data. It requires due diligence to check that the person identifying as the parent is an identifiable adult, using reliable identity/age details or details voluntarily provided or an authorised-entity token. This is not text requiring every visitor to an adult-only product to buy a paid 18+ check.

Random Loop is not a low-risk static information site. It proposes anonymous one-to-one stranger communication and video. A jurisdiction-specific risk assessment may therefore require stronger checks than the minimum rules that apply to other online services. The current application also independently requires provider-backed verification for the adult member path. That requirement is an **existing product/architecture gate**, not proof that Indian law universally requires Yoti, Veriff or another paid provider.

**Recommended immediate policy:** keep the current launch hold. Continue to let the site record an honest age declaration and Terms/Privacy consent, but keep adult member access and all public stranger matching disabled until the operator has approved a jurisdiction-by-jurisdiction policy and completed the teen-safety and privacy reviews.

**Lowest-cost option if legally approved for a particular launch jurisdiction:** one-time self-declaration, recorded with its own policy version and timestamp, plus a strict age-separated product design and moderation controls. This costs no verification fee but is not high-assurance and must not be described as independent verification. Do not use it as a substitute in a jurisdiction or service category that requires highly effective age assurance.

## 1. Separate the legal question from the software gate

### India

The DPDP Act defines a child as an individual who has not completed 18 years. Section 9 addresses processing a child's personal data, including verifiable parental consent. The DPDP Rules, 2025 Rule 10 specifies due diligence for checking that the person asserting parental status is an identifiable adult. Rules 3 and 5–16, including Rule 10, are scheduled to commence on 13 May 2027 under the published eighteen-month commencement provision.

The currently published Information Technology (Intermediary Guidelines and Digital Media Ethics Code) Rules, 2021 were updated by MeitY as at 10 February 2026, with corrigenda dated 26 February 2026. Their intermediary due-diligence and grievance obligations need to be reviewed for Random Loop's exact role, size, functionality and content model. The reviewed text does not establish a blanket rule that every ordinary Indian user-to-user service must purchase an independent age-verification provider before any adult account can exist.

**Implication:** an India-only self-declaration policy may be a candidate for legal review; this research does not certify that it is sufficient for Random Loop's anonymous text/video model. The adult operator should obtain a written Indian legal opinion addressing the actual product, age-segregation, moderation, child-data processing, complaint response, retention, and launch date.

### United Kingdom

Ofcom's age-assurance guidance, updated 10 December 2026, says self-declaration of age is not capable of being highly effective age assurance (HEAA). Its examples of methods capable of HEAA at 18 include digital identity, facial age estimation, mobile-network operator checks, open banking, credit-card checks and photo-ID matching. The exact duty depends on the Online Safety Act service categorisation and the content/feature assessment; do not assume every website has the same requirement.

On 8 December 2026, regulations concerning access to certain restricted social-media services by children under 16 were laid before Parliament. Ofcom says they are subject to parliamentary approval and draft guidance consultation through 27 January 2027. As at this review date, treat these as proposed future changes, not as already operative requirements.

**Implication:** where Random Loop is in scope of an existing UK duty requiring HEAA for a feature, self-declaration alone is not a suitable choice. An approved HEAA-capable method and a service-specific assessment are required.

### European Union

DSA Article 28 requires online platforms accessible to minors to put in place appropriate and proportionate measures to ensure a high level of privacy, safety and security for minors. Article 28(3) says compliance does not oblige platforms to process additional personal data solely to assess whether a recipient is a minor. The European Commission's 14 July 2025 minors guidelines are guidance for applying the DSA; they recommend proportionate child-protection measures, including measures addressing harmful content and unwanted stranger contact. They do not establish a universal mandate to buy one named commercial age-check service for every user.

**Implication:** assess whether the service is an online platform accessible to minors, its actual risks, its size/status and the measures that are proportionate. A data-minimising age attribute may be preferable to collecting and retaining identity documents, but the chosen method must be effective enough for the particular risk and legal duty.

## 2. Entry methods compared

| Method                        | Cost / friction                       | What it proves                                                           | Limits                                                                                                                     |
| ----------------------------- | ------------------------------------- | ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| One-time 18+ self-declaration | No provider fee; very low friction    | The user made a timestamped statement                                    | No independent proof; not HEAA under Ofcom guidance                                                                        |
| Entered date of birth         | No provider fee; moderate data burden | Only a self-reported date                                                | A date field does not verify identity or age; it can collect more personal data than needed                                |
| Selfie age estimation         | Provider fee; low-to-medium friction  | A provider estimates an age or threshold outcome from a live selfie      | Probabilistic; false accepts/rejections are possible; camera and biometric/privacy review needed; give a secure fallback   |
| Document + selfie check       | Provider fee; high friction           | Document DOB/authenticity plus face match/liveness, depending on product | More sensitive data, access barriers and fallback/support obligations; confirm exact Indian documents in the exact product |
| Digital ID / age token        | Product- and country-dependent        | A signed age attribute / over-age outcome                                | Availability, issuing scheme, interoperability, price and retention must be confirmed for each country                     |

**Design rule:** store the minimum result required for the policy, for example a boolean/age band, method, provider reference, decision time and policy version. Do not retain ID images, selfies, document numbers or full DOB unless a documented legal necessity and retention schedule require them.

## 3. Yoti

### Relevant products and evidence

Yoti's Age Verification Service (AVS) documentation describes age estimation from a real-time selfie, Digital ID, identity-document scanning, credit-card checks and regional methods. Its documentation says that AVS can return an over/under result or age result without giving the relying service directly identifying information. Its create-session flow is server initiated with a private API key; the backend can configure an age threshold, session expiry, callback and notification/webhook URL.

Yoti's Doc Scan description says it accepts ID documents from more than 200 countries and territories and can return an over/under result or DOB after document authenticity and selfie/document checks. The separate Yoti Identity Verification supported-document page explicitly lists India Aadhaar and PAN (and lists e-Aadhaar separately as a digital document). **Do not infer from that separate Identity Verification list that Aadhaar or PAN is definitely enabled for the AVS Doc Scan product on Random Loop's proposed plan.** Ask Yoti for written confirmation of the exact AVS method, issuing-country/document codes, e-Aadhaar requirements, and any organisation whitelist before choosing it.

Yoti publishes a data-minimisation approach for AVS, but different Yoti products describe different processing and retention details. Its Headless IDV documentation describes temporary processing/storage of captured ID/selfie data with deletion after a completed session (and a shorter expiry for abandoned sessions). The contract, DPA and product-specific retention schedule must be reviewed; do not translate a marketing statement into a blanket promise that every product never stores any data.

### Pricing and setup

No public per-check AVS price was identified in the reviewed developer documentation. Obtain a quote including the minimum monthly fee, per-check pricing, volume tiers, sandbox scope, onboarding charges, data residency, retry pricing and support.

Yoti onboarding requires an organisation-level Hub account, organisation review and API keys. The documentation describes organisation details and billing details as part of setup. Any account, contract or credentials must be owned and managed by the adult legal/business operator, not a minor.

### Fit

Yoti is a strong candidate for a privacy-first hosted age result if its India method and quote fit the launch plan. A selfie-estimation-first journey can reduce friction; keep a separate document/digital-ID fallback for uncertain outcomes and false rejections. For an 18+ barrier, the Yoti documentation recommends setting age-estimation thresholds above the required age (its example uses a higher threshold than 18). That can exclude genuine 18–20-year-old adults, so the fallback is important.

## 4. Veriff

### Relevant products and evidence

Veriff lists Identity Verification, Age Validation and Age Estimation as separate products. Its Age Estimation documentation describes a selfie-only estimation flow, a separate integration configured by a Solutions Engineer, and decision delivery by webhook or GET decision endpoint. It recommends passing a unique user reference such as vendorData. The webhook payload may contain estimatedAge and estimatedGender. **Random Loop must ignore estimatedGender entirely**: do not use it for profile gender, matching priority, analytics, profiling or eligibility.

Veriff's current public self-serve pricing page advertises:

| Plan      | Published price per verification | Published minimum monthly commitment |
| --------- | -------------------------------: | -----------------------------------: |
| Essential |                          US$0.80 |                                US$49 |
| Plus      |                          US$1.39 |                                US$99 |
| Premium   |                          US$1.89 |                               US$209 |

The same public page describes a 15-day trial, 50 live verifications and unlimited sandbox test verifications. Pricing is subject to Veriff's current commercial terms; confirm whether the chosen Age Validation or Age Estimation product is included in the listed IDV plan or separately priced. The headline $0.80 is not necessarily the effective rate for very small monthly volume because of the $49 minimum.

Veriff advertises 230+ countries/territories and 12,500+ supported documents. The sources reviewed did not confirm the exact Indian document types enabled for the particular product and account configuration. Do not promise Aadhaar/PAN acceptance without a current country-specific supported-document list or written provider confirmation.

### Fit

Veriff has more transparent published self-serve pricing. It is worth a quote/trial comparison if Random Loop needs document-based age validation, but validate Indian document acceptance and age-product billing first. The selfie-only age-estimation integration requires separate setup and a real decision webhook.

## 5. Recommendation for Random Loop

1. **Do not buy either service yet.** First decide which countries will be served at launch and get a written legal/privacy/safety review for each. The legal/business owner must approve any provider account and contract.
2. **Keep the product policy configurable, but fail closed by default.** Model a jurisdiction policy with distinct choices such as 'self_declaration_only' and 'independent_provider_required'. The default for every not-yet-reviewed jurisdiction must remain blocked. A configuration option is not approval to turn it on.
3. **India-only, after written approval:** compare a no-provider declaration policy against a provider policy. If counsel signs off that self-declaration is acceptable for the exact service and launch date, use the existing one-time declaration with versioned notice/Terms consent, strict teen/adult separation, risk controls, and re-review before 13 May 2027. Do not call this independent verification.
4. **UK service in scope of a HEAA duty:** do not use self-declaration as the age gate. Evaluate an HEAA-capable provider method; for a broad international service, request both Yoti AVS and Veriff quotes with the exact Indian and UK method/document matrix.
5. **EU:** choose a proportionate, privacy-preserving measure based on the DSA accessibility/risk assessment. Do not collect a full ID solely because it is convenient if a less intrusive method can meet the documented standard.
6. **Commercial comparison:** Veriff has the clearest published entry price (US$0.80/check with a US$49 monthly minimum); Yoti AVS pricing requires a quote. There is not enough verified pricing/document coverage to call either the absolute cheapest for all launch countries.

## 6. Required secure integration architecture

If an independent provider is selected:

1. The signed-in application backend creates the provider session. Never expose the provider API secret to browser JavaScript.
2. Bind the provider session to the existing application user ID server-side using an unpredictable reference/nonce. Do not accept a user-supplied account ID from the browser.
3. Redirect the user to the provider-hosted flow or supported SDK.
4. Accept the signed provider decision webhook only after verifying the provider's signature/authenticity, timestamp, expected session, account binding, decision status and threshold. Handle duplicate webhooks idempotently.
5. Do not treat a browser redirect, query parameter, client flag or return-to-site page as proof of success.
6. Only the server may set provider-backed fields after a verified passing decision. Keep the self-declaration timestamp/version separate from provider source, result, reference and verification timestamp.
7. Store minimal evidence (provider, session reference, method, threshold, outcome, decision timestamp, policy version and a small security audit record). Avoid retaining ID/selfie media and full DOB unless necessary and contractually/legally justified.
8. Make provider failure, timeout, unsupported-document and manual-review outcomes fail closed for the restricted feature. Provide a support/fallback path without admin-created verification records.

## 7. Current application status

- Guest age declaration and independent age verification remain separate.
- The database constraint that verified-age records need provider evidence is an application architecture safeguard. It is not being removed.
- The current Staging accounts remain unverified; no records were changed to make them pass.
- The public stranger Text/Video gates remain closed.
- No Yoti or Veriff account, key, webhook, sandbox or contract has been created or integrated.
- No provider policy has been approved. Therefore no self-declaration-only adult feature launch has been enabled.

## 8. Primary source links reviewed

- India DPDP Act, 2023 (official India Code): https://www.indiacode.nic.in/bitstream/123456789/22037/1/a2023-22.pdf
- DPDP Rules, 2025 (official MeitY / Gazette): https://www.meity.gov.in/static/uploads/2025/11/53450e6e5dc0bfa85ebd78686cadad39.pdf
- MeitY DPDP Rules and commencement documents: https://www.meity.gov.in/documents/act-and-policies/digital-personal-data-protection-rules-2025-gDOxUjMtQWa
- MeitY IT Intermediary Rules, updated 10 February 2026: https://www.meity.gov.in/static/uploads/2026/02/550681ab908f8afb135b0ad42816a1c9.pdf
- Ofcom age-assurance duties (updated 10 December 2026): https://www.ofcom.org.uk/online-safety/protecting-children/age-assurance
- EU Digital Services Act Article 28: https://eur-lex.europa.eu/eli/reg/2022/2065
- European Commission minors guidelines overview (14 July 2025): https://commission.europa.eu/news-and-media/news/minimising-risks-children-and-young-people-face-online-2025-07-14_en
- Yoti AVS methods: https://developers.yoti.com/age-verification/methods
- Yoti AVS privacy: https://developers.yoti.com/age-verification/data-privacy
- Yoti AVS create session / callback: https://developers.yoti.com/age-verification/create-a-session
- Yoti AVS Doc Scan: https://developers.yoti.com/age-verification/doc-scan
- Yoti Identity Verification supported documents (separate product): https://developers.yoti.com/identity-verification/supported-documents
- Veriff pricing: https://www.veriff.com/pricing
- Veriff Age Estimation integration: https://devdocs.veriff.com/docs/age-estimation
- Veriff decision webhook: https://devdocs.veriff.com/docs/decision-webhook

This is an engineering and public-source research note, not a legal opinion. Counsel must confirm the operator's exact business model, target countries, app-store rules, age policy, data flows and any sector-specific obligations before changing launch gates.