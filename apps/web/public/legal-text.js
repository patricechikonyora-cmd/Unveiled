// The app's public documents, in one place. The app shows them on its own screens and the server shows the same words
// as public web pages (/legal/...), which both app stores require. Plain data only: no markup.
// Every statement here must match what the software does. Change the words when the software changes.

export const POLICY_VERSION = '2026-12';
export const POLICY_DATE = '23 December 2026';
const TBA = 'to be added before launch';

/** @param c contact details from the server; missing ones are shown as "to be added before launch". */
export function legalPages(c = {}) {
  const entity = c.entity || `EverVow (registered business name ${TBA})`;
  const email = c.email || `(contact email ${TBA})`;
  const address = c.address || `(postal address ${TBA})`;
  const safetyName = c.safetyName || `(name ${TBA})`;
  const safetyEmail = c.safetyEmail || `(safety email ${TBA})`;
  return {
    terms: {
      title: 'Terms of use',
      intro: 'These are the rules for using Unveiled. Please read them before you join.',
      sections: [
        ['Who we are', [`Unveiled is run by ${entity}. You can reach us at ${email}.`]],
        ['Who can join', ['You must be 18 or older.', ['Use your own, true details.', 'Have only one account.', 'Pass our identity check before you are introduced to anyone.', 'Do not join if you have been convicted of a violent or sexual offence, or if we have removed you before.']]],
        ['What Unveiled does', ['We introduce you to one person at a time, based on what you tell us. You exchange letters without names or photos, each decide privately whether to meet, and see each other’s profile only if you both say yes after the date.', 'We cannot promise that you will be introduced to someone, or that a connection will last.']],
        ['How to treat people', ['You are responsible for what you write and do. The following are not allowed:', ['Threats, harassment, hate or encouraging anyone to harm themselves.', 'Sexual messages that were not invited, or any sexual content.', 'Any sexual content about, or sexual interest in, anyone under 18. We remove it, close the account and report it to the authorities.', 'Asking another member for money, gifts, gift cards or cryptocurrency.', 'Pretending to be someone else.', 'Sharing contact details before you are both unveiled, or sharing another member’s letters, profile or photos at any time.', 'Advertising, spam, or collecting information about members.']]],
        ['Checks on what you send', ['Letters, Pulse messages and other messages are checked automatically before they are sent. Threats, hate, sexual messages, requests for money and, before unveiling, contact details are refused. Automatic checks make mistakes, so please report anything that gets through.']],
        ['Reporting and blocking', ['You can block or report the person you are connected with at any time, in Privacy and safety or on the screen you are using. They are not told who reported them.', 'We may warn, pause or remove an account that breaks these rules, and limit an account while we look into a report.']],
        ['Meeting in person', ['Meet in a public place, arrange your own way there and back, and tell someone you trust. You can leave at any time.', 'We check identity, but we do not carry out criminal background checks, and a check is never a promise about how someone will behave. Take care of yourself, and call your local emergency number if you are in danger.']],
        ['Not a counselling service', ['Discovery, My Portrait and The Haven are for reflection. They are not medical, psychological or legal advice.']],
        ['Your words', ['What you write stays yours. You let us store it and show it to the people it is meant for, so that Unveiled can work. We do not use your story publicly unless both partners agree, and either of you can take that back.']],
        ['Paying', ['Unveiled is free at the moment. If that changes, we will show the price and ask you first.']],
        ['Leaving', ['You can delete your account at any time in You, then Your data. See “Delete your account”.']],
        ['Changes', ['If we change these terms in a way that matters to you, we will tell you in the app before the change applies.']],
      ],
    },
    privacy: {
      title: 'Privacy policy',
      intro: 'What we collect, why, who can see it, how long we keep it, and what you can do about it.',
      sections: [
        ['Who is responsible', [`${entity} is responsible for your information. Privacy questions and requests: ${email}. Post: ${address}.`]],
        ['What we collect from you', [['Your account: email address, password (stored only in scrambled form) and date of birth.', 'Your profile: first name, gender, who you would like to meet, city, country, what you are looking for and what you write about yourself.', 'Your values and preferences, which can include your faith and whether you want children. You choose whether to give these.', 'Your Discovery answers, My Portrait, polls and moods.', 'Private writing: reflections, unsent letters and Haven entries.', 'Letters, Pulse messages and other messages.', 'Dates: when you are free, your general area and budget, your answers to a plan, and your check-ins.', 'A trusted contact, if you add one: their name, phone or email. Please ask them first.', 'Reports you make, and notes about your identity check.']]],
        ['What we do not collect', ['We do not read your contacts, your precise location, your photos or your microphone. There is no advertising, and there are no advertising or tracking tools.']],
        ['Why we use it', [['To introduce you to someone, and let you write to each other and meet.', 'To check that members are adults and who they say they are.', 'To keep people safe: automatic checks on messages, reports and date check-ins.', 'To send you messages about your account, such as a password reset.', 'To find and fix faults.'], 'Faith and similar details are sensitive. We use them only for matching, because you chose to give them, and you can remove them at any time.']],
        ['What the other person sees', ['Before you are both unveiled: your letters, a short description of what you have in common, and any Discovery answers you chose to share with them. No name, age, photo or city. In Pulse, and in a connection that began there, your first name is shown, and in such a connection your age too.', 'After you are both unveiled: your profile. If either of you ends the connection, or blocks the other, that access stops.']],
        ['What our staff see', ['Staff see only what their job needs. People who plan dates do not see names. Our staff tools do not show your journal, Haven entries or private letters. If you report a Pulse conversation, safety staff can read it. Safety reports are seen only by safety staff, and sensitive actions are recorded.']],
        ['Who else handles your information', ['We do not sell your information. These companies may process it for us, only to run Unveiled:', ['The company that hosts our servers and database.', 'Postmark, to send account emails.', 'Sentry, to tell us about faults. We remove personal details from those reports.', 'Anthropic, only if you turn on adaptive questions. It receives a few of your multiple-choice Discovery answers, without your name or anything you wrote.'], 'EverVow Weddings receives your contact details only if both partners ask for that. Your trusted contact would learn only when and where your date is, and only if you need help. We share information with the authorities when the law requires it or someone is in serious danger.']],
        ['Cookies and storage', ['We use one cookie, to keep you signed in. Your device also remembers small settings, such as which Home view you used last. Nothing is used to follow you elsewhere.']],
        ['How long we keep it', [['Your account, profile, answers and writing: until you delete them or your account.', 'Pulse messages: hidden when the conversation closes, then deleted 30 days later. We keep them that long so that a report can be looked into.', 'Letters and messages: until the person who wrote them deletes their account.', 'Old sign-ins and unused reset links: deleted about 7 days after they expire.', 'Safety reports and staff records: kept after an account is deleted, no longer linked to that account.']]],
        ['Your choices and rights', ['In You, then Your data, you can download a copy of your information or delete your account. You can correct your profile, remove Discovery answers, choose what to share, and turn adaptive questions off at any time.', `Depending on where you live, you may also have the right to object, to limit how we use your information, or to complain to your data protection authority. Write to ${email}.`]],
        ['How we protect it', ['Information is encrypted while it travels between your device and our servers. Passwords and sign-ins are stored in scrambled form. No system is perfectly secure, and we will tell you if something happens that puts you at risk.']],
        ['Children', ['Unveiled is only for adults. If we learn that a member is under 18, we remove the account.']],
        ['Changes', ['If we change this policy in a way that matters to you, we will tell you in the app first.']],
      ],
    },
    'child-safety': {
      title: 'Child safety standards',
      intro: 'Unveiled is only for adults. We do not tolerate child sexual abuse or exploitation in any form.',
      sections: [
        ['What is forbidden', [['Any image, text or other content that sexualises a child.', 'Grooming, or any attempt to contact a child for sexual reasons.', 'Sextortion, trafficking, or offering or asking for any of the above.', 'Using Unveiled if you are under 18, or helping a child to use it.']]],
        ['How we prevent it', [['Members confirm that they are 18 or older when they join, and must pass an identity check before they meet or message anyone.', 'Messages are checked automatically, and sexual references to children are refused.', 'Members cannot send photos or videos to each other in Unveiled.']]],
        ['How to report', ['In the app, open You, then Privacy and safety, then Report a concern. In Pulse, use Report a concern on the conversation. Choose “May be under 18” if you think someone is a child.', `You can also write to our child safety contact, ${safetyName}, at ${safetyEmail}. You do not need an account.`, 'If a child is in immediate danger, call your local emergency number first.']],
        ['What we do', ['We review these reports first. When we confirm child sexual abuse material or exploitation, we remove it, close the account, keep what the law requires, and report it to the National Center for Missing & Exploited Children in the United States or the authority for the country concerned.', 'We follow the child safety laws that apply where we operate.']],
      ],
    },
    'delete-account': {
      title: 'Delete your account',
      intro: 'You can delete your Unveiled account and its data yourself, in the app or on the web. It takes effect straight away and cannot be undone.',
      sections: [
        ['How to delete it', [['Sign in to Unveiled, in the app or in a web browser.', 'Open You, then Your data.', 'Choose Delete my account and confirm with your password.']]],
        ['If you cannot sign in', [`Write to ${email} from the email address you joined with, and ask us to delete your account. We will check that it is you before we do.`]],
        ['What is deleted', [['Your account, profile, preferences and answers.', 'Your Portrait, journals and Haven entries.', 'Letters, answers and messages you wrote.', 'Your dates, check-ins, trusted contact and notifications.'], 'If you are in a connection, it closes. The other person is told only that it has closed.']],
        ['What is kept', ['Safety reports, and records of what our staff did, are kept to protect other members. They are no longer linked to your account.']],
        ['Delete only some of your data', ['You do not have to leave. You can remove Discovery answers, your Portrait and private writing one by one in the app.']],
      ],
    },
    contact: {
      title: 'Contact us',
      intro: 'We are glad to help.',
      sections: [
        ['Questions, privacy and account help', [`Email: ${email}`, `Post: ${address}`]],
        ['Safety', ['For something that happened with another member, please use Report a concern in the app: it reaches the right people fastest.', `Child safety contact: ${safetyName}, ${safetyEmail}.`, 'In immediate danger, call your local emergency number (911 in the US and Canada, 999 in the UK).']],
      ],
    },
  };
}
export const LEGAL_ORDER = ['terms', 'privacy', 'child-safety', 'delete-account', 'contact'];
