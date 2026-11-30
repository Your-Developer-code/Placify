export const COLLEGE_MAIL_DOMAIN = 'kletech.ac.in';
export const SYNTHETIC_MAIL_DOMAIN = 'demo.placify.local';

export const USN_BRANCH_DEPARTMENT_MAP: Readonly<Record<string, string>> = {
  BCS: 'Computer Science & Engineering',
  BDS: 'Data Science & AI',
  BEE: 'Electrical Engineering',
  BME: 'Mechanical Engineering',
  BEC: 'Electronics & Communication Engineering',
  BCV: 'Civil Engineering',
};

export const SYNTHETIC_BRANCH_CODE_TO_DEPARTMENT: Readonly<Record<string, string>> = {
  CSE: 'CSE',
  CAI: 'CSE (AI)',
  ECE: 'ECE',
  VLS: 'Electronics (VLSI Design & Technology)',
  EEE: 'EEE',
  MEC: 'Mechanical',
  AUR: 'Automation & Robotics',
  CIV: 'Civil',
  BIO: 'Biotechnology',
  ARC: 'Architecture',
};

export const DEPARTMENT_TO_SYNTHETIC_CODE: Readonly<Record<string, string>> = {
  CSE: 'CSE',
  'CSE (AI)': 'CAI',
  ECE: 'ECE',
  'Electronics (VLSI Design & Technology)': 'VLS',
  EEE: 'EEE',
  Mechanical: 'MEC',
  'Automation & Robotics': 'AUR',
  Civil: 'CIV',
  Biotechnology: 'BIO',
  Architecture: 'ARC',
};

export interface ParsedStudentUsn {
  usn: string;
  email: string;
  admissionYear: number;
  graduationYear: number;
  branchCode: string;
  department: string | null;
  admissionNumber: string;
}

const BARE_USN_REGEX = /^01fe(\d{2})([a-z]{2,4})(\d{3})$/i;
const COLLEGE_USN_EMAIL_REGEX = /^01fe(\d{2})([a-z]{2,4})(\d{3})@kletech\.ac\.in$/i;
const BARE_SYN_USN_REGEX = /^syn(\d{2})([a-z]{3})(\d{3,4})$/i;
const SYNTHETIC_USN_EMAIL_REGEX = /^syn(\d{2})([a-z]{3})(\d{3,4})@demo\.placify\.local$/i;

export function parseStudentUsn(rawValue: string): ParsedStudentUsn | null {
  const trimmed = rawValue.trim();
  if (!trimmed) {
    return null;
  }

  const synEmailMatch = trimmed.match(SYNTHETIC_USN_EMAIL_REGEX);
  const synBareMatch = synEmailMatch ?? trimmed.match(BARE_SYN_USN_REGEX);
  if (synBareMatch) {
    const yearPart = synBareMatch[1];
    const branchPart = synBareMatch[2];
    const rollPart = synBareMatch[3];
    if (!yearPart || !branchPart || !rollPart) {
      return null;
    }
    const branchCode = branchPart.toUpperCase();
    const graduationYear = 2000 + Number(yearPart);
    const usn = `SYN${yearPart}${branchCode}${rollPart}`;
    return {
      usn,
      email: `${usn.toLowerCase()}@${SYNTHETIC_MAIL_DOMAIN}`,
      admissionYear: graduationYear - 4,
      graduationYear,
      branchCode,
      department: SYNTHETIC_BRANCH_CODE_TO_DEPARTMENT[branchCode] ?? null,
      admissionNumber: rollPart,
    };
  }

  const emailMatch = trimmed.match(COLLEGE_USN_EMAIL_REGEX);
  const bareMatch = emailMatch ?? trimmed.match(BARE_USN_REGEX);
  if (!bareMatch) {
    return null;
  }

  const yearPart = bareMatch[1];
  const branchPart = bareMatch[2];
  const rollPart = bareMatch[3];
  if (!yearPart || !branchPart || !rollPart) {
    return null;
  }

  const branchCode = branchPart.toUpperCase();
  const admissionYear = 2000 + Number(yearPart);
  const usn = `01FE${yearPart}${branchCode}${rollPart}`;
  return {
    usn,
    email: `${usn.toLowerCase()}@${COLLEGE_MAIL_DOMAIN}`,
    admissionYear,
    graduationYear: admissionYear + 3,
    branchCode,
    department: USN_BRANCH_DEPARTMENT_MAP[branchCode] ?? null,
    admissionNumber: rollPart,
  };
}

export function normalizeLoginIdentifier(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return '';
  }
  const bareSynMatch = trimmed.match(BARE_SYN_USN_REGEX);
  if (bareSynMatch) {
    return `${trimmed.toLowerCase()}@${SYNTHETIC_MAIL_DOMAIN}`;
  }
  const bareMatch = trimmed.match(BARE_USN_REGEX);
  if (bareMatch) {
    return `${trimmed.toLowerCase()}@${COLLEGE_MAIL_DOMAIN}`;
  }
  return trimmed.toLowerCase();
}
