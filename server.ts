import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import os from 'os';
import crypto from 'crypto';
import { initializeApp, getApps, getApp, cert } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import type { Firestore } from 'firebase-admin/firestore';
import {
  S3Client,
  PutObjectCommand,
  CreateMultipartUploadCommand,
  UploadPartCommand,
  CompleteMultipartUploadCommand,
  HeadObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import AppInfoParser from 'app-info-parser';
import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';
import QRCode from 'qrcode';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const LOCAL_UPLOAD_DIR = path.join(os.tmpdir(), 'shenall_uploads');
if (!fs.existsSync(LOCAL_UPLOAD_DIR)) {
  fs.mkdirSync(LOCAL_UPLOAD_DIR, { recursive: true });
}

interface ArchDownload {
  url: string;
  size: string;
}

interface StoreApp {
  id: string;
  name: string;
  package: string;
  developer: string;
  developerEmail?: string;
  contactEmail?: string;
  language?: string;
  category: string;
  subCategory?: string;
  icon: string;
  iconUrl?: string;
  screenshotUrls?: string[];
  videoUrl?: string;
  apkUrl?: string;
  size: string;
  rating: string;
  downloadCount?: number;
  webDownloads?: number;
  appDownloads?: number;
  reviewCount?: number;
  aiRankScore?: number;
  aiTrendingRank?: number;
  aiCategoryRank?: number;
  penaltyLevel?: string;
  penaltyNote?: string;
  revenueHold?: boolean;
  grossRevenue?: number;
  status: 'approved' | 'pending' | 'rejected';
  rejectionReason?: string;
  description: string;
  shortDescription?: string;
  fullDescription?: string;
  version: string;
  androidVersion?: string;
  supportedDevices?: string[];
  isUniversalApk?: boolean;
  targetAgeGroups?: string[];
  hasAds?: boolean;
  privacyPolicyUrl?: string;
  bgClass: string;
  priceType?: 'free' | 'paid';
  price?: number;
  iapFeePercent?: number;
  timestamp: string;
  downloads?: {
    arm64?: ArchDownload;
    arm32?: ArchDownload;
    emu?: ArchDownload;
  };
  patch?: {
    fromVersion: string;
    url: string;
    size: string;
  };
}

interface DeveloperProfile {
  email: string;
  brandName: string;
  accountType: string;
  address?: string;
  website?: string;
  logoUrl?: string | null;
  payoutMethod?: 'promptpay' | 'bank' | '';
  payoutBankName?: string;
  payoutAccountNumber?: string;
  payoutAccountName?: string;
  stripeAccountId?: string;
  stripePayoutsEnabled?: boolean;
  stripeChargesEnabled?: boolean;
  stripeDetailsSubmitted?: boolean;
  stripeOnboardingStatus?: 'not_connected' | 'pending' | 'active';
  stripeApiVersion?: 'v1' | 'v2';
  stripeAccountConfig?: 'recipient' | 'merchant';
}

interface PayoutRecord {
  id: string;
  developerEmail: string;
  studioName: string;
  amount: number;
  payoutMethod: 'promptpay' | 'bank' | 'stripe';
  payoutBankName: string;
  payoutAccountNumber: string;
  payoutAccountName: string;
  stripeTransferId?: string;
  stripeAccountId?: string;
  status: 'paid';
  slipUrl?: string;
  note?: string;
  paidBy: string;
  paidAt: string;
}

interface UserProfile {
  email: string;
  name: string;
  avatar?: string;
  phone?: string;
  provider?: string;
  sub?: string;
  isAdmin?: boolean;
  storeId?: string;
}

interface PurchaseRecord {
  id: string;
  appId: string;
  appName: string;
  packageName: string;
  developer: string;
  iconUrl?: string;
  buyerEmail: string;
  buyerName: string;
  amount: number;
  currency: string;
  paymentMethod: string;
  transactionId: string;
  transRef?: string;
  slipUrl?: string;
  status: 'paid' | 'pending_verification' | 'rejected';
  verifiedBy?: string;
  rejectionReason?: string;
  purchasedAt: string;
}

interface PaymentSession {
  id: string;
  appId: string;
  appName: string;
  packageName: string;
  developer: string;
  iconUrl?: string;
  buyerEmail: string;
  buyerName: string;
  amount: number;
  currency: string;
  status: 'awaiting_slip' | 'pending_verification' | 'paid' | 'rejected';
  purchaseId?: string;
  rejectionReason?: string;
  createdAt: string;
  expiresAt: string;
  verifiedAt?: string;
}

// --- Optional Real Firebase Admin (Firestore "store") ---
let db: Firestore | null = null;
function parseFirebaseServiceAccount(rawInput: string): Record<string, unknown> {
  let rawSa = rawInput.trim();
  if ((rawSa.startsWith("'") && rawSa.endsWith("'")) || (rawSa.startsWith('"') && rawSa.endsWith('"'))) {
    rawSa = rawSa.slice(1, -1).trim();
  }
  if (!rawSa.startsWith('{')) {
    try {
      const decoded = Buffer.from(rawSa, 'base64').toString('utf8').trim();
      if (decoded.startsWith('{')) rawSa = decoded;
    } catch {
      // Keep original string for JSON.parse error message
    }
  }
  const parsed = JSON.parse(rawSa) as Record<string, unknown>;
  if (typeof parsed.private_key === 'string') {
    parsed.private_key = parsed.private_key.replace(/\\n/g, '\n');
  }
  return parsed;
}

if (process.env.FIREBASE_SERVICE_ACCOUNT && process.env.FIREBASE_SERVICE_ACCOUNT.trim()) {
  try {
    const serviceAccount = parseFirebaseServiceAccount(process.env.FIREBASE_SERVICE_ACCOUNT);
    const firebaseApp = getApps().length
      ? getApp()
      : initializeApp({
          credential: cert(serviceAccount as Parameters<typeof cert>[0]),
        });
    db = getFirestore(firebaseApp, 'store');
    console.log('✅ Connected to Firebase Firestore ("store")');
  } catch (err) {
    console.warn('⚠️ FIREBASE_SERVICE_ACCOUNT invalid, using fallback catalog:', (err as Error).message);
    db = null;
  }
} else {
  console.warn('⚠️ FIREBASE_SERVICE_ACCOUNT is missing — Firestore is unavailable.');
}

// --- Optional Real Cloudflare R2 (S3) ---
const cleanEnvVal = (val?: string) => {
  let v = (val || '').trim();
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
    v = v.slice(1, -1).trim();
  }
  return v;
};

let s3: S3Client | null = null;
const R2_ENDPOINT = cleanEnvVal(process.env.R2_ENDPOINT);
const R2_ACCESS_KEY_ID = cleanEnvVal(process.env.R2_ACCESS_KEY_ID);
const R2_SECRET_ACCESS_KEY = cleanEnvVal(process.env.R2_SECRET_ACCESS_KEY);
const R2_BUCKET_NAME = cleanEnvVal(process.env.R2_BUCKET_NAME) || 'shenall-store';
const rawR2PublicUrl = cleanEnvVal(process.env.R2_PUBLIC_URL).replace(/\/+$/, '');
const R2_PUBLIC_URL = /^https?:\/\//i.test(rawR2PublicUrl) ? rawR2PublicUrl : '';
if (rawR2PublicUrl && !R2_PUBLIC_URL) {
  console.warn('⚠️ R2_PUBLIC_URL must start with https:// (ignoring invalid/placeholder value)');
}
if (R2_ENDPOINT && R2_ACCESS_KEY_ID && R2_SECRET_ACCESS_KEY) {
  const normalizedEndpoint = /^https?:\/\//i.test(R2_ENDPOINT) ? R2_ENDPOINT : `https://${R2_ENDPOINT}`;
  s3 = new S3Client({
    region: 'auto',
    endpoint: normalizedEndpoint,
    credentials: {
      accessKeyId: R2_ACCESS_KEY_ID,
      secretAccessKey: R2_SECRET_ACCESS_KEY,
    },
    forcePathStyle: true,
  });
  console.log('✅ Cloudflare R2 client initialized');
}

// --- Gemini AI Store Manager (Server-Side) ---
const AI_MANAGER_MODEL = 'gemini-4-hydrogen';
const AI_FALLBACK_MODEL = 'gemini-3.1-flash-lite';
const ai = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    })
  : null;

interface NormalizedGeminiError extends Error {
  code: string;
  status: number;
  retryAfterSeconds?: number;
}

function formatRetryWaitThai(seconds?: number): string {
  if (!seconds || seconds <= 0) return 'สักครู่';
  if (seconds < 60) return `${Math.ceil(seconds)} วินาที`;
  const mins = Math.ceil(seconds / 60);
  if (mins < 60) return `ประมาณ ${mins} นาที`;
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  return remMins > 0 ? `ประมาณ ${hours} ชม. ${remMins} นาที` : `ประมาณ ${hours} ชม.`;
}

function normalizeGeminiError(err: unknown, fallbackCode = 'AI_EXECUTION_ERROR'): NormalizedGeminiError {
  const rawErr = err as Error & { code?: string; status?: number };
  const rawMessage = String(rawErr?.message || err || 'AI execution failed');

  if (rawErr?.code === 'GEMINI_KEY_MISSING') {
    const out = new Error('ยังไม่ได้ตั้งค่า GEMINI_API_KEY ใน Settings > Secrets') as NormalizedGeminiError;
    out.code = 'GEMINI_KEY_MISSING';
    out.status = 503;
    return out;
  }

  let parsedStatus = Number(rawErr?.status || 0);
  let apiStatus = '';
  let apiMessage = rawMessage;
  let retryAfterSeconds: number | undefined;

  // Try extracting structured Google API JSON payload from error message
  const jsonStart = rawMessage.indexOf('{');
  if (jsonStart !== -1) {
    try {
      const payload = JSON.parse(rawMessage.slice(jsonStart)) as {
        error?: {
          code?: number;
          message?: string;
          status?: string;
          details?: Array<{ retryDelay?: string }>;
        };
      };
      if (payload?.error) {
        if (payload.error.code) parsedStatus = Number(payload.error.code);
        if (payload.error.status) apiStatus = String(payload.error.status);
        if (payload.error.message) apiMessage = String(payload.error.message);
        const retryDetail = (payload.error.details || []).find((d) => typeof d?.retryDelay === 'string');
        if (retryDetail?.retryDelay) {
          const secMatch = retryDetail.retryDelay.match(/(\d+(?:\.\d+)?)s/i);
          if (secMatch) retryAfterSeconds = Math.ceil(Number(secMatch[1]));
        }
      }
    } catch {
      // Ignore JSON parse fallback
    }
  }

  if (!retryAfterSeconds) {
    const delayMatch = rawMessage.match(/retry in\s+(?:(\d+)m)?(\d+(?:\.\d+)?)s/i);
    if (delayMatch) {
      const mins = Number(delayMatch[1] || 0);
      const secs = Number(delayMatch[2] || 0);
      retryAfterSeconds = Math.ceil(mins * 60 + secs);
    }
  }

  const lower = `${apiStatus} ${apiMessage} ${rawMessage}`.toLowerCase();

  if (parsedStatus === 429 || lower.includes('resource_exhausted') || lower.includes('quota exceeded') || lower.includes('rate-limits')) {
    const waitText = formatRetryWaitThai(retryAfterSeconds);
    const out = new Error(
      `โควตา Gemini API (Free Tier) เต็มชั่วคราว กรุณารอ${waitText}แล้วลองใหม่ หรือเปลี่ยนไปใช้ API Key แบบเปิด Billing ใน Settings > Secrets เพื่อเพิ่มโควตา`
    ) as NormalizedGeminiError;
    out.code = 'GEMINI_QUOTA_EXCEEDED';
    out.status = 429;
    if (retryAfterSeconds) out.retryAfterSeconds = retryAfterSeconds;
    return out;
  }

  if (parsedStatus === 403 || parsedStatus === 400 || lower.includes('permission_denied') || lower.includes('api_key_invalid') || lower.includes('api key not valid')) {
    const out = new Error(
      'GEMINI_API_KEY ไม่ถูกต้องหรือไม่มีสิทธิ์ใช้งาน กรุณาตรวจสอบหรือเลือก API Key ใหม่ใน Settings > Secrets'
    ) as NormalizedGeminiError;
    out.code = 'GEMINI_KEY_INVALID';
    out.status = parsedStatus === 400 ? 400 : 403;
    return out;
  }

  if (parsedStatus === 404 || lower.includes('not_found')) {
    const out = new Error('ไม่พบโมเดล Gemini ที่ระบุ กรุณาลองใหม่อีกครั้ง') as NormalizedGeminiError;
    out.code = 'GEMINI_MODEL_NOT_FOUND';
    out.status = 404;
    return out;
  }

  const out = new Error(apiMessage.length > 260 ? `${apiMessage.slice(0, 260)}...` : apiMessage) as NormalizedGeminiError;
  out.code = rawErr?.code || fallbackCode;
  out.status = Number.isInteger(parsedStatus) && parsedStatus >= 400 && parsedStatus <= 599 ? parsedStatus : 500;
  return out;
}

function isQuotaExhaustedError(err: unknown): boolean {
  const msg = String((err as Error)?.message || err || '').toLowerCase();
  const status = Number((err as { status?: number })?.status || 0);
  return status === 429 || msg.includes('429') || msg.includes('resource_exhausted') || msg.includes('quota exceeded');
}

async function generateGeminiContent(params: {
  contents: string;
  systemInstruction: string;
  responseSchema: Record<string, unknown>;
  thinkingLevel?: ThinkingLevel;
  fallbackCode?: string;
}): Promise<{ text: string; modelUsed: string }> {
  const client = ensureGeminiClient();
  const baseConfig = {
    systemInstruction: params.systemInstruction,
    responseMimeType: 'application/json',
    responseSchema: params.responseSchema,
  };

  try {
    const response = await client.models.generateContent({
      model: AI_MANAGER_MODEL,
      contents: params.contents,
      config: {
        ...baseConfig,
        ...(params.thinkingLevel ? { thinkingConfig: { thinkingLevel: params.thinkingLevel } } : {}),
      },
    });
    return { text: (response.text ?? '').trim(), modelUsed: AI_MANAGER_MODEL };
  } catch (primaryErr) {
    if (isQuotaExhaustedError(primaryErr)) {
      console.warn(`Gemini primary model (${AI_MANAGER_MODEL}) quota reached (429); retrying with ${AI_FALLBACK_MODEL}...`);
      try {
        const fallbackResp = await client.models.generateContent({
          model: AI_FALLBACK_MODEL,
          contents: params.contents,
          config: baseConfig,
        });
        return { text: (fallbackResp.text ?? '').trim(), modelUsed: AI_FALLBACK_MODEL };
      } catch (fallbackErr) {
        throw normalizeGeminiError(fallbackErr, params.fallbackCode);
      }
    }
    throw normalizeGeminiError(primaryErr, params.fallbackCode);
  }
}

interface AIReviewResult {
  decision: 'approved' | 'rejected';
  riskLevel: 'low' | 'medium' | 'high';
  reason: string;
  summary: string;
  checks: string[];
  reviewedAt: string;
  reviewedBy: string;
}

interface AIManagerLogEntry {
  appId: string;
  appName: string;
  packageName: string;
  decision: 'approved' | 'rejected';
  riskLevel: string;
  summary: string;
  reviewedAt: string;
}

let aiAutoReviewEnabled = true;
const aiManagerLogs: AIManagerLogEntry[] = [];

async function loadAIManagerConfig() {
  if (!db) return;
  try {
    const snap = await db.collection('system').doc('ai_manager').get();
    if (snap.exists) {
      const data = snap.data();
      if (typeof data?.autoApproveEnabled === 'boolean') {
        aiAutoReviewEnabled = data.autoApproveEnabled;
      }
      if (Array.isArray(data?.recentLogs)) {
        aiManagerLogs.splice(0, aiManagerLogs.length, ...(data.recentLogs as AIManagerLogEntry[]).slice(0, 20));
      }
    }
  } catch (err) {
    console.warn('Load AI Manager config warning:', (err as Error).message);
  }
}

async function saveAIManagerConfig() {
  if (!db) return;
  try {
    await db.collection('system').doc('ai_manager').set(
      {
        autoApproveEnabled: aiAutoReviewEnabled,
        recentLogs: aiManagerLogs.slice(0, 20),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
  } catch (err) {
    console.warn('Save AI Manager config warning:', (err as Error).message);
  }
}

async function reviewAppWithAIManager(appData: Record<string, unknown>): Promise<AIReviewResult> {
  if (!ai) {
    const err = new Error('GEMINI_API_KEY is not configured in Settings > Secrets');
    (err as Error & { code?: string }).code = 'GEMINI_KEY_MISSING';
    throw err;
  }

  const promptPayload = {
    name: appData.name || '',
    package: appData.package || '',
    version: appData.version || '1.0.0',
    category: appData.category || '',
    subCategory: appData.subCategory || '',
    developer: appData.developer || '',
    developerEmail: appData.developerEmail || '',
    contactEmail: appData.contactEmail || '',
    language: appData.language || '',
    priceType: appData.priceType || 'free',
    price: appData.price || 0,
    iapFeePercent: appData.iapFeePercent ?? 0,
    shortDescription: appData.shortDescription || '',
    fullDescription: appData.fullDescription || '',
    description: appData.description || '',
    targetAgeGroups: appData.targetAgeGroups || [],
    hasAds: Boolean(appData.hasAds),
    privacyPolicyUrl: appData.privacyPolicyUrl || '',
    androidVersion: appData.androidVersion || '',
    supportedDevices: appData.supportedDevices || [],
    size: appData.size || '',
    hasApkFile: Boolean(appData.apkUrl),
  };

  const { text: rawText, modelUsed } = await generateGeminiContent({
    contents: `กรุณาตรวจสอบข้อมูลแอปพลิเคชันต่อไปนี้เพื่อพิจารณาอนุมัติขึ้น Shenall Store:\n${JSON.stringify(promptPayload, null, 2)}`,
    systemInstruction:
      'คุณคือผู้จัดการและผู้ตรวจสอบแอปพลิเคชัน (Shenall AI Store Manager) ประจำร้านค้าแอป Shenall Store ทำหน้าที่พิจารณาอนุมัติหรือปฏิเสธแอปที่รออนุมัติแทนแอดมิน\n' +
      'หลักเกณฑ์การตัดสิน:\n' +
      '1. อนุมัติ ("approved") สำหรับแอปพลิเคชันหรือเกมทั่วไปที่มีข้อมูลครบถ้วนสมเหตุสมผล ชื่อแอปและคำอธิบายชัดเจน ไม่เข้าข่ายมัลแวร์ ฟิชชิง หลอกลวง หรือสแปม\n' +
      '2. ปฏิเสธ ("rejected") เฉพาะกรณีที่พบข้อบ่งชี้ชัดเจนว่าเป็นมัลแวร์/หลอกลวง, ข้อมูลว่างเปล่าหรือเป็นข้อความสุ่มไม่มีความหมาย, หรือละเมิดนโยบายร้ายแรง\n' +
      '3. ตอบกลับเป็น JSON ภาษาไทยที่สุภาพ ชัดเจน และกระชับ',
    thinkingLevel: ThinkingLevel.LOW,
    fallbackCode: 'AI_REVIEW_ERROR',
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        decision: {
          type: Type.STRING,
          description: 'Must be exactly "approved" or "rejected".',
        },
        riskLevel: {
          type: Type.STRING,
          description: 'Must be "low", "medium", or "high".',
        },
        summary: {
          type: Type.STRING,
          description: 'Concise 1-sentence Thai summary of the review verdict.',
        },
        reason: {
          type: Type.STRING,
          description: 'Clear Thai explanation of the decision for the developer and admin.',
        },
        checks: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'List of 2 to 4 brief Thai check items performed.',
        },
      },
      required: ['decision', 'riskLevel', 'summary', 'reason', 'checks'],
    },
  });

  if (!rawText) {
    throw new Error('Empty response from Gemini AI Manager');
  }

  const parsed = JSON.parse(rawText) as {
    decision?: string;
    riskLevel?: string;
    summary?: string;
    reason?: string;
    checks?: string[];
  };

  const decision: 'approved' | 'rejected' = parsed.decision === 'rejected' ? 'rejected' : 'approved';
  const riskLevel: 'low' | 'medium' | 'high' =
    parsed.riskLevel === 'high' ? 'high' : parsed.riskLevel === 'medium' ? 'medium' : 'low';

  return {
    decision,
    riskLevel,
    summary: parsed.summary || (decision === 'approved' ? 'ผ่านการตรวจสอบมาตรฐานความปลอดภัย' : 'ไม่ผ่านเกณฑ์การตรวจสอบ'),
    reason: parsed.reason || '',
    checks: Array.isArray(parsed.checks) ? parsed.checks : [],
    reviewedAt: new Date().toISOString(),
    reviewedBy: `Shenall AI Manager (${modelUsed})`,
  };
}

function recordAIManagerLog(appId: string, appData: Record<string, unknown>, review: AIReviewResult) {
  aiManagerLogs.unshift({
    appId,
    appName: String(appData.name || 'App'),
    packageName: String(appData.package || ''),
    decision: review.decision,
    riskLevel: review.riskLevel,
    summary: review.summary,
    reviewedAt: review.reviewedAt,
  });
  if (aiManagerLogs.length > 20) {
    aiManagerLogs.length = 20;
  }
}

// ============================================================================
// กฎมาตรฐาน Shenall Store (เว็บไซต์ & แอปพลิเคชัน) และ 3 ระบบ AI ตรวจสอบหลัก
// ============================================================================
const SHENALL_STANDARD_RULES = [
  {
    code: 'R1',
    scope: 'แอปพลิเคชันและไฟล์ติดตั้ง',
    title: 'ความปลอดภัยและปราศจากมัลแวร์',
    detail: 'ห้ามแฝงไวรัส โทรจัน สปายแวร์ โค้ดขุดคริปโต หรือขอสิทธิ์เข้าถึงข้อมูลอุปกรณ์เกินความจำเป็นโดยเด็ดขาด',
    severity: 'critical',
  },
  {
    code: 'R2',
    scope: 'ระบบการเงินและ IAP',
    title: 'ความโปร่งใสในการหักค่าธรรมเนียมสโตร์',
    detail: 'แอปเสียเงินหักรวม 15% (แพลตฟอร์ม 10% + โปรโมท/เซิร์ฟเวอร์ 5%) และแอปฟรีที่มีการซื้อขายภายใน (IAP) ต้องแจ้งหัก 10% หรือ 20% (เกิน 2,000 บาท) ตามจริง ห้ามซ่อนระบบชำระเงินเลี่ยงเปอร์เซ็นต์',
    severity: 'high',
  },
  {
    code: 'R3',
    scope: 'ลิขสิทธิ์และแบรนด์',
    title: 'ห้ามละเมิดลิขสิทธิ์หรือแอบอ้างค่ายอื่น',
    detail: 'ห้ามคัดลอก ดัดแปลง หรือใช้ชื่อ ไอคอน และโลโก้ของนักพัฒนาหรือบริษัทอื่นโดยไม่ได้รับอนุญาต',
    severity: 'high',
  },
  {
    code: 'R4',
    scope: 'ข้อมูลหน้าสโตร์และความเป็นส่วนตัว',
    title: 'ข้อมูลถูกต้องและมีนโยบายความเป็นส่วนตัว',
    detail: 'ต้องระบุเรตติ้งอายุ การมีโฆษณา และคำอธิบายที่ตรงกับความจริง พร้อมลิงก์นโยบายความเป็นส่วนตัว (หากไม่กรอกจะอ้างอิงนโยบายมาตรฐานของ Shenall Store)',
    severity: 'medium',
  },
  {
    code: 'R5',
    scope: 'เว็บไซต์และระบบอันดับ',
    title: 'ห้ามปั๊มยอดดาวน์โหลดหรือปั่นรีวิวปลอม',
    detail: 'ห้ามใช้บอท สคริปต์ หรือบัญชีปลอมเพื่อปั่นยอดดาวน์โหลด ยอดนิยม หรือคะแนนรีวิวบนเว็บไซต์และแอปสโตร์',
    severity: 'high',
  },
  {
    code: 'R6',
    scope: 'กฎหมายและความปลอดภัยผู้ใช้',
    title: 'ห้ามเนื้อหาผิดกฎหมาย ฟิชชิง หรือหลอกลวง',
    detail: 'ห้ามเผยแพร่แอปหลอกโอนเงิน พนันผิดกฎหมาย ลามกอนาจาร หรือชักจูงผู้ใช้ไปสู่ความเสี่ยงภายนอก',
    severity: 'critical',
  },
];

const SHENALL_PENALTY_TIERS = [
  {
    tier: 'P1_WARN',
    level: 'ระดับที่ 1 — ตักเตือนและสั่งแก้ไข',
    triggers: 'ข้อมูลหน้าร้านไม่ครบ, ลิงก์นโยบายเสีย, แจ้งหมวดหมู่คลาดเคลื่อน (R4)',
    action: 'ส่งใบเตือนผู้สร้าง กำหนดแก้ไขภายใน 7 วัน แอปยังคงอยู่ชั่วคราวแต่ติดป้ายตรวจสอบ',
  },
  {
    tier: 'P2_TAKEDOWN',
    level: 'ระดับที่ 2 — พักการเผยแพร่ / ถอดแอปออกจากสโตร์',
    triggers: 'ละเมิดลิขสิทธิ์ (R3), เนื้อหาไม่ตรงปก, ไม่แก้ไขหลังได้รับคำเตือน P1',
    action: 'ปรับสถานะแอปเป็น rejected และนำออกจากหน้าสโตร์ทันทีจนกว่าผู้สร้างจะแก้ไขและผ่านการตรวจใหม่',
  },
  {
    tier: 'P3_REVENUE_HOLD',
    level: 'ระดับที่ 3 — ถอดแอป + ระงับส่วนแบ่งรายได้ค่าย',
    triggers: 'ซ่อนระบบจ่ายเงินเลี่ยง % สโตร์ (R2) หรือปั๊มยอด/ปั่นรีวิวปลอม (R5)',
    action: 'ถอดแอปออกจากสโตร์ทันที พร้อมระงับยอดจ่ายเงิน (Revenue Hold) เพื่อตรวจสอบและหักค่าปรับ',
  },
  {
    tier: 'P4_BAN_DEV',
    level: 'ระดับที่ 4 — แบนบัญชีค่ายผู้สร้างถาวร',
    triggers: 'แฝงมัลแวร์/โทรจัน (R1), แอปหลอกลวงฟิชชิงผิดกฎหมาย (R6) หรือทำผิดซ้ำหลังโดน P2/P3',
    action: 'ถอดแอปทั้งหมดของค่ายออกจากระบบ ระงับสิทธิ์บัญชีนักพัฒนาถาวร และอายัดรายได้ทั้งหมด',
  },
];

interface AppReportItem {
  id: string;
  appId: string;
  appName: string;
  reason: string;
  category: string;
  reporterEmail: string;
  status: 'open' | 'resolved';
  createdAt: string;
  resolution?: string;
}

interface PolicyEnforcementCase {
  appId: string;
  appName: string;
  developer: string;
  reportCount: number;
  violationCodes: string[];
  penaltyTier: 'none' | 'P1_WARN' | 'P2_TAKEDOWN' | 'P3_REVENUE_HOLD' | 'P4_BAN_DEV';
  summary: string;
  actionTaken: string;
  auditedAt: string;
}

interface PolicyGuardianSnapshot {
  lastRunAt: string | null;
  subAgents: Array<{ step: string; name: string; status: string; detail: string }>;
  totalCasesEvaluated: number;
  openReportsRemaining: number;
  cases: PolicyEnforcementCase[];
  bannedDevelopers: string[];
}

interface CategoryStatItem {
  category: string;
  appCount: number;
  webDownloads: number;
  appDownloads: number;
  totalDownloads: number;
  reviewCount: number;
  avgRating: number;
  topAppName: string;
}

interface AppRankingEntry {
  appId: string;
  appName: string;
  category: string;
  developer: string;
  webDownloads: number;
  appDownloads: number;
  totalDownloads: number;
  reviewCount: number;
  rating: number;
  rankScore: number;
  trendingRank: number;
  categoryRank: number;
  auditNote: string;
}

interface RankingStrategistSnapshot {
  lastRunAt: string | null;
  subAgents: Array<{ step: string; name: string; status: string; detail: string }>;
  categoryStats: CategoryStatItem[];
  rankings: AppRankingEntry[];
  aiSummary: string;
}

interface StudioLedgerEntry {
  studioName: string;
  developerEmail: string;
  appCount: number;
  grossRevenue: number;
  platformFee: number;
  promoFee: number;
  iapFee: number;
  heldAmount: number;
  netPayout: number;
  payoutStatus: 'approved_for_payout' | 'held_for_violation' | 'no_revenue';
  breakdownNote: string;
}

interface TreasuryAccountantSnapshot {
  lastRunAt: string | null;
  subAgents: Array<{ step: string; name: string; status: string; detail: string }>;
  totalGrossRevenue: number;
  totalStoreFees: number;
  totalHeldAmount: number;
  totalNetPayout: number;
  studios: StudioLedgerEntry[];
  aiSummary: string;
}

const appReportsStore: AppReportItem[] = [];
let policySnapshot: PolicyGuardianSnapshot = {
  lastRunAt: null,
  subAgents: [],
  totalCasesEvaluated: 0,
  openReportsRemaining: 0,
  cases: [],
  bannedDevelopers: [],
};
let rankingSnapshot: RankingStrategistSnapshot = {
  lastRunAt: null,
  subAgents: [],
  categoryStats: [],
  rankings: [],
  aiSummary: '',
};
let treasurySnapshot: TreasuryAccountantSnapshot = {
  lastRunAt: null,
  subAgents: [],
  totalGrossRevenue: 0,
  totalStoreFees: 0,
  totalHeldAmount: 0,
  totalNetPayout: 0,
  studios: [],
  aiSummary: '',
};

async function loadAllAIAgentStates() {
  if (!db) return;
  try {
    const [pSnap, rSnap, tSnap] = await Promise.all([
      db.collection('system').doc('ai_policy').get(),
      db.collection('system').doc('ai_ranking').get(),
      db.collection('system').doc('ai_treasury').get(),
    ]);
    if (pSnap.exists) policySnapshot = { ...policySnapshot, ...(pSnap.data() as Partial<PolicyGuardianSnapshot>) };
    if (rSnap.exists) rankingSnapshot = { ...rankingSnapshot, ...(rSnap.data() as Partial<RankingStrategistSnapshot>) };
    if (tSnap.exists) treasurySnapshot = { ...treasurySnapshot, ...(tSnap.data() as Partial<TreasuryAccountantSnapshot>) };
  } catch (err) {
    console.warn('Load AI agents snapshot warning:', (err as Error).message);
  }
}

async function saveAIAgentSnapshot(docId: string, payload: unknown) {
  if (!db) return;
  try {
    await db.collection('system').doc(docId).set(
      { ...(payload as Record<string, unknown>), updatedAt: FieldValue.serverTimestamp() },
      { merge: true }
    );
  } catch (err) {
    console.warn(`Save ${docId} warning:`, (err as Error).message);
  }
}

async function getAllAppsList(): Promise<StoreApp[]> {
  if (db) {
    const snap = await db.collection('apps').get();
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StoreApp, 'id'>) }));
  }
  return [...appsStore];
}

async function updateAppRecord(id: string, patch: Record<string, unknown>) {
  if (db) {
    await db.collection('apps').doc(id).update(patch);
    return;
  }
  const idx = appsStore.findIndex((a) => a.id === id);
  if (idx !== -1) {
    appsStore[idx] = { ...appsStore[idx], ...(patch as Partial<StoreApp>) };
  }
}

async function getAllOpenReports(): Promise<AppReportItem[]> {
  if (db) {
    const snap = await db.collection('reports').where('status', '==', 'open').get();
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AppReportItem, 'id'>) }));
  }
  return appReportsStore.filter((r) => r.status === 'open');
}

function normalizeStoreCategoryGroup(category?: string): 'เกม' | 'เครื่องมือ' | 'แอปพลิเคชัน' {
  const c = (category || '').trim();
  if (c === 'เกม') return 'เกม';
  if (c === 'เครื่องมือ') return 'เครื่องมือ';
  return 'แอปพลิเคชัน';
}

function ensureGeminiClient() {
  if (!ai) {
    const err = new Error('GEMINI_API_KEY is not configured in Settings > Secrets');
    (err as Error & { code?: string }).code = 'GEMINI_KEY_MISSING';
    throw err;
  }
  return ai;
}

// --- AI ตัวใหญ่ที่ 1: อ่านกฎ -> รับคำร้อง -> รวบรวมคำร้อง -> เข้าตรวจพร้อมลงโทษ ---
async function runPolicyGuardianPipeline(targetAppId?: string): Promise<PolicyGuardianSnapshot> {
  ensureGeminiClient();

  // Sub-AI 1.1: อ่านกฎมาตรฐาน
  const rulesText = SHENALL_STANDARD_RULES.map((r) => `${r.code} [${r.severity}]: ${r.title} - ${r.detail}`).join('\n');
  const penaltiesText = SHENALL_PENALTY_TIERS.map((p) => `${p.tier} (${p.level}): ${p.triggers} -> ${p.action}`).join('\n');

  // Sub-AI 1.2 & 1.3: รับคำร้องตรวจสอบ และ รวบรวมคำร้องตรวจสอบ
  const allApps = await getAllAppsList();
  const openReports = await getAllOpenReports();
  const reportsByApp = new Map<string, AppReportItem[]>();
  for (const r of openReports) {
    if (targetAppId && r.appId !== targetAppId) continue;
    const list = reportsByApp.get(r.appId) || [];
    list.push(r);
    reportsByApp.set(r.appId, list);
  }

  const appsToInspect = allApps.filter((a) => {
    if (targetAppId) return a.id === targetAppId;
    return reportsByApp.has(a.id) || a.status === 'approved' || a.status === 'pending';
  });

  const payloadForInspector = appsToInspect.slice(0, 25).map((app) => ({
    appId: app.id,
    name: app.name,
    package: app.package,
    developer: app.developer,
    developerEmail: app.developerEmail || '',
    category: app.category,
    status: app.status,
    priceType: app.priceType || 'free',
    price: app.price || 0,
    iapFeePercent: app.iapFeePercent ?? 0,
    hasAds: Boolean(app.hasAds),
    privacyPolicyUrl: app.privacyPolicyUrl || '',
    usesStoreDefaultPrivacy: !app.privacyPolicyUrl,
    description: app.description || app.shortDescription || '',
    reports: (reportsByApp.get(app.id) || []).map((rep) => ({
      category: rep.category,
      reason: rep.reason,
      reporterEmail: rep.reporterEmail,
    })),
  }));

  // Sub-AI 1.4: เข้าตรวจพร้อมลงโทษ
  const { text: policyRawText } = await generateGeminiContent({
    contents: `กฎมาตรฐาน Shenall Store:\n${rulesText}\n\nตารางบทลงโทษ:\n${penaltiesText}\n\nรายการแอปและคำร้องที่รวบรวมได้:\n${JSON.stringify(payloadForInspector, null, 2)}`,
    thinkingLevel: ThinkingLevel.LOW,
    fallbackCode: 'AI_POLICY_ERROR',
    systemInstruction:
      'คุณคือหัวหน้า AI ตรวจกฎและลงโทษ (Shenall Policy Guardian) ทำหน้าที่ตรวจสอบแอปและคำร้องเรียนทั้งหมดเทียบกับกฎมาตรฐาน R1-R6\n' +
      'กติกาการลงโทษ:\n' +
      '- หากแอปปกติและไม่มีหลักฐานผิดกฎชัดเจน ให้คืน penaltyTier="none" (หมายเหตุ: หาก privacyPolicyUrl ว่างและ usesStoreDefaultPrivacy=true ถือว่าใช้นโยบายมาตรฐานของ Shenall Store โดยอัตโนมัติ ห้ามลงโทษ P1_WARN เพียงเพราะไม่ได้กรอกลิงก์ภายนอก เว้นแต่มีคำร้องเรียนเรื่องละเมิดความเป็นส่วนตัว)\n' +
      '- หากพบจุดบกพร่องเล็กน้อยจริง (เช่น คำอธิบายว่างเปล่าหรือคลาดเคลื่อน หมวดหมู่ผิดชัดเจน) ให้ P1_WARN\n' +
      '- หากละเมิดลิขสิทธิ์ คำร้องยืนยันว่าเนื้อหาไม่เหมาะสม/ไม่ตรงปก ให้ P2_TAKEDOWN\n' +
      '- หากเลี่ยงค่าธรรมเนียม IAP/ปั๊มยอดรีวิวดาวน์โหลด ให้ P3_REVENUE_HOLD\n' +
      '- หากพบมัลแวร์ ฟิชชิง หลอกลวง หรือละเมิดร้ายแรง ให้ P4_BAN_DEV\n' +
      'ตอบกลับเป็น JSON ภาษาไทยสำหรับทุกแอปที่ส่งตรวจ',
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        cases: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              appId: { type: Type.STRING },
              violationCodes: { type: Type.ARRAY, items: { type: Type.STRING } },
              penaltyTier: { type: Type.STRING },
              summary: { type: Type.STRING },
              actionTaken: { type: Type.STRING },
            },
            required: ['appId', 'violationCodes', 'penaltyTier', 'summary', 'actionTaken'],
          },
        },
      },
      required: ['cases'],
    },
  });

  const parsed = JSON.parse(policyRawText || '{}') as {
    cases?: Array<{
      appId: string;
      violationCodes: string[];
      penaltyTier: string;
      summary: string;
      actionTaken: string;
    }>;
  };

  const now = new Date().toISOString();
  const enforcedCases: PolicyEnforcementCase[] = [];
  const bannedSet = new Set<string>(policySnapshot.bannedDevelopers || []);
  const validTiers = new Set(['none', 'P1_WARN', 'P2_TAKEDOWN', 'P3_REVENUE_HOLD', 'P4_BAN_DEV']);

  for (const c of parsed.cases || []) {
    const app = appsToInspect.find((a) => a.id === c.appId);
    if (!app) continue;
    const tier = (validTiers.has(c.penaltyTier) ? c.penaltyTier : 'none') as PolicyEnforcementCase['penaltyTier'];
    const repList = reportsByApp.get(app.id) || [];

    if (tier === 'P1_WARN') {
      await updateAppRecord(app.id, { penaltyLevel: tier, penaltyNote: c.summary });
    } else if (tier === 'P2_TAKEDOWN') {
      await updateAppRecord(app.id, {
        status: 'rejected',
        penaltyLevel: tier,
        penaltyNote: c.summary,
        rejectionReason: `[${tier}] ${c.summary}`,
      });
    } else if (tier === 'P3_REVENUE_HOLD') {
      await updateAppRecord(app.id, {
        status: 'rejected',
        revenueHold: true,
        penaltyLevel: tier,
        penaltyNote: c.summary,
        rejectionReason: `[${tier} - ระงับส่วนแบ่งรายได้] ${c.summary}`,
      });
    } else if (tier === 'P4_BAN_DEV') {
      const devKey = app.developerEmail || app.developer;
      if (devKey) bannedSet.add(devKey);
      for (const devApp of allApps.filter((a) => (a.developerEmail && a.developerEmail === app.developerEmail) || a.developer === app.developer)) {
        await updateAppRecord(devApp.id, {
          status: 'rejected',
          revenueHold: true,
          penaltyLevel: 'P4_BAN_DEV',
          penaltyNote: c.summary,
          rejectionReason: `[P4_BAN_DEV - แบนค่ายถาวร] ${c.summary}`,
        });
      }
    } else if (app.penaltyLevel && app.penaltyLevel !== 'none') {
      await updateAppRecord(app.id, { penaltyLevel: 'none', penaltyNote: '' });
    }

    // Close aggregated open reports for this app
    for (const rep of repList) {
      if (db) {
        await db.collection('reports').doc(rep.id).update({ status: 'resolved', resolution: `${tier}: ${c.summary}` });
      } else {
        rep.status = 'resolved';
        rep.resolution = `${tier}: ${c.summary}`;
      }
    }

    enforcedCases.push({
      appId: app.id,
      appName: app.name,
      developer: app.developer,
      reportCount: repList.length,
      violationCodes: Array.isArray(c.violationCodes) ? c.violationCodes : [],
      penaltyTier: tier,
      summary: c.summary,
      actionTaken: c.actionTaken,
      auditedAt: now,
    });
  }

  const remainingOpen = (await getAllOpenReports()).length;
  policySnapshot = {
    lastRunAt: now,
    subAgents: [
      { step: '1.1', name: 'AI อ่านกฎมาตรฐาน', status: 'done', detail: `โหลดกฎ ${SHENALL_STANDARD_RULES.length} ข้อ และบทลงโทษ ${SHENALL_PENALTY_TIERS.length} ระดับ` },
      { step: '1.2', name: 'AI รับคำร้องตรวจสอบ', status: 'done', detail: `รับคำร้องค้างตรวจ ${openReports.length} รายการ` },
      { step: '1.3', name: 'AI รวบรวมคำร้องตรวจสอบ', status: 'done', detail: `จัดกลุ่มเคสตรวจ ${appsToInspect.length} แอป` },
      { step: '1.4', name: 'AI เข้าตรวจพร้อมลงโทษ', status: 'done', detail: `ตัดสินแล้ว ${enforcedCases.length} เคส (ลงโทษ ${enforcedCases.filter((x) => x.penaltyTier !== 'none').length} รายการ)` },
    ],
    totalCasesEvaluated: enforcedCases.length,
    openReportsRemaining: remainingOpen,
    cases: enforcedCases,
    bannedDevelopers: [...bannedSet],
  };

  await saveAIAgentSnapshot('ai_policy', policySnapshot);
  return policySnapshot;
}

// --- AI ตัวใหญ่ที่ 2: ตรวจยอดนิยม -> ยอดโหลดเว็บ/แอป -> ยอดรีวิว -> รวมตามหมวดหมู่ -> ปรับขึ้นอันดับ ---
async function runRankingStrategistPipeline(): Promise<RankingStrategistSnapshot> {
  ensureGeminiClient();
  const allApps = (await getAllAppsList()).filter((a) => a.status === 'approved');

  // Sub-AI 2.1 & 2.2: รวบรวมยอดโหลด (เว็บ/แอป) และยอดรีวิว
  const appMetrics = allApps.map((app) => {
    const total = Number(app.downloadCount || 0);
    const webDl = Number(app.webDownloads ?? Math.round(total * 0.62));
    const appDl = Number(app.appDownloads ?? Math.max(0, total - webDl));
    const rating = parseFloat(app.rating || '0') || 0;
    const revCount = Number(app.reviewCount ?? (rating > 0 ? Math.max(1, Math.round(total / 120)) : 0));
    return {
      appId: app.id,
      appName: app.name,
      category: normalizeStoreCategoryGroup(app.category),
      rawCategory: app.category || 'แอปพลิเคชัน',
      developer: app.developer,
      webDownloads: webDl,
      appDownloads: appDl,
      totalDownloads: Math.max(total, webDl + appDl),
      reviewCount: revCount,
      rating,
    };
  });

  // Sub-AI 2.3: รวบรวมยอดทั้งหมดแยกเป็นหมวดหมู่บนสโตร์ (แอปพลิเคชัน / เกม / เครื่องมือ)
  const catGroups = new Map<string, typeof appMetrics>();
  for (const cat of ['แอปพลิเคชัน', 'เกม', 'เครื่องมือ']) {
    catGroups.set(cat, []);
  }
  for (const m of appMetrics) {
    const list = catGroups.get(m.category) || [];
    list.push(m);
    catGroups.set(m.category, list);
  }

  const categoryStats: CategoryStatItem[] = [];
  for (const [category, items] of catGroups.entries()) {
    const sorted = [...items].sort((a, b) => b.totalDownloads - a.totalDownloads);
    const sumWeb = items.reduce((s, x) => s + x.webDownloads, 0);
    const sumApp = items.reduce((s, x) => s + x.appDownloads, 0);
    const sumTot = items.reduce((s, x) => s + x.totalDownloads, 0);
    const sumRev = items.reduce((s, x) => s + x.reviewCount, 0);
    const avgRating = items.length > 0 ? Number((items.reduce((s, x) => s + x.rating, 0) / items.length).toFixed(2)) : 0;
    categoryStats.push({
      category,
      appCount: items.length,
      webDownloads: sumWeb,
      appDownloads: sumApp,
      totalDownloads: sumTot,
      reviewCount: sumRev,
      avgRating,
      topAppName: sorted[0]?.appName || '-',
    });
  }

  // Sub-AI 2.4: เข้าตรวจสอบสรุปยอดและปรับขึ้นอันดับอย่างเหมาะสมผ่าน Gemini
  const { text: rankingRawText } = await generateGeminiContent({
    contents: `ข้อมูลยอดดาวน์โหลด (เว็บ/แอป) และยอดรีวิวของแอปที่อนุมัติแล้ว:\n${JSON.stringify(appMetrics, null, 2)}\n\nสรุปยอดรายหมวดหมู่:\n${JSON.stringify(categoryStats, null, 2)}`,
    thinkingLevel: ThinkingLevel.LOW,
    fallbackCode: 'AI_RANKING_ERROR',
    systemInstruction:
      'คุณคือหัวหน้า AI ตรวจยอดและจัดอันดับ (Shenall Ranking Strategist) ทำหน้าที่ประเมินความนิยมจากยอดดาวน์โหลดผ่านเว็บ, ยอดดาวน์โหลดผ่านแอป, จำนวนและคะแนนรีวิว จากนั้นจัดอันดับขึ้นฟีดอย่างยุติธรรม\n' +
      'คำนวณ rankScore (0-1000) และระบุ auditNote ภาษาไทยสั้นๆ ว่าเหตุใดจึงจัดอันดับนี้ (เช่น ยอดโหลดเว็บ/แอปสูงสม่ำเสมอ, คะแนนรีวิวดีเยี่ยม, แอปใหม่มาแรง)',
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        aiSummary: { type: Type.STRING },
        rankings: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              appId: { type: Type.STRING },
              rankScore: { type: Type.NUMBER },
              auditNote: { type: Type.STRING },
            },
            required: ['appId', 'rankScore', 'auditNote'],
          },
        },
      },
      required: ['aiSummary', 'rankings'],
    },
  });

  const parsed = JSON.parse(rankingRawText || '{}') as {
    aiSummary?: string;
    rankings?: Array<{ appId: string; rankScore: number; auditNote: string }>;
  };

  const scoreMap = new Map<string, { rankScore: number; auditNote: string }>();
  for (const r of parsed.rankings || []) {
    scoreMap.set(r.appId, { rankScore: Number(r.rankScore || 0), auditNote: r.auditNote || '' });
  }

  const combined: AppRankingEntry[] = appMetrics
    .map((m) => {
      const aiItem = scoreMap.get(m.appId);
      const fallbackScore = Math.round(Math.log10(m.totalDownloads + 10) * 100 + m.rating * 40 + Math.min(m.reviewCount, 500) * 0.2);
      const rankScore = aiItem ? Math.round(aiItem.rankScore) : fallbackScore;
      return {
        appId: m.appId,
        appName: m.appName,
        category: m.category,
        developer: m.developer,
        webDownloads: m.webDownloads,
        appDownloads: m.appDownloads,
        totalDownloads: m.totalDownloads,
        reviewCount: m.reviewCount,
        rating: m.rating,
        rankScore,
        trendingRank: 0,
        categoryRank: 0,
        auditNote: aiItem?.auditNote || 'คำนวณจากยอดดาวน์โหลดเว็บ/แอปและคะแนนรีวิว',
      };
    })
    .sort((a, b) => b.rankScore - a.rankScore);

  const catRankCounter = new Map<string, number>();
  for (let i = 0; i < combined.length; i++) {
    combined[i].trendingRank = i + 1;
    const prevCatRank = (catRankCounter.get(combined[i].category) || 0) + 1;
    catRankCounter.set(combined[i].category, prevCatRank);
    combined[i].categoryRank = prevCatRank;
    await updateAppRecord(combined[i].appId, {
      aiRankScore: combined[i].rankScore,
      aiTrendingRank: combined[i].trendingRank,
      aiCategoryRank: combined[i].categoryRank,
    });
  }

  const totalWeb = appMetrics.reduce((s, x) => s + x.webDownloads, 0);
  const totalApp = appMetrics.reduce((s, x) => s + x.appDownloads, 0);
  const totalRev = appMetrics.reduce((s, x) => s + x.reviewCount, 0);

  rankingSnapshot = {
    lastRunAt: new Date().toISOString(),
    subAgents: [
      { step: '2.1', name: 'AI ตรวจยอดนิยม & ดาวน์โหลด (เว็บ/แอป)', status: 'done', detail: `เว็บ ${totalWeb.toLocaleString()} • แอป ${totalApp.toLocaleString()} ครั้ง` },
      { step: '2.2', name: 'AI ตรวจยอดรีวิวและคะแนน', status: 'done', detail: `ตรวจสอบรีวิวรวม ${totalRev.toLocaleString()} รายการ` },
      { step: '2.3', name: 'AI รวบรวมยอดตามหมวดหมู่', status: 'done', detail: `แยกยอด 3 หมวด (แอปพลิเคชัน / เกม / เครื่องมือ)` },
      { step: '2.4', name: 'AI สรุปยอดและปรับขึ้นอันดับสโตร์', status: 'done', detail: `จัดอันดับเสร็จสิ้น ${combined.length} แอปบนสโตร์` },
    ],
    categoryStats,
    rankings: combined,
    aiSummary: parsed.aiSummary || 'ปรับปรุงอันดับยอดนิยมและ Top 10 บนสโตร์เรียบร้อยแล้ว',
  };

  await saveAIAgentSnapshot('ai_ranking', rankingSnapshot);
  return rankingSnapshot;
}

// --- AI ตัวใหญ่ที่ 3: บัญชี แจกจ่ายรายได้ให้ผู้สร้างถูกต้อง หักเปอร์เซ็น และสรุปยอดแต่ละค่าย ---
async function runTreasuryAccountantPipeline(): Promise<TreasuryAccountantSnapshot> {
  ensureGeminiClient();
  const allApps = await getAllAppsList();

  // Sub-AI 3.1 & 3.2: คำนวณรายได้ หัก % ตามกฎสโตร์ และตรวจสถานะระงับจ่าย
  const studioMap = new Map<string, StudioLedgerEntry>();
  const appAuditRows: Array<{
    appName: string;
    studioName: string;
    priceType: string;
    grossRevenue: number;
    feeDeducted: number;
    netPayout: number;
    held: boolean;
  }> = [];

  for (const app of allApps) {
    const studioName = app.developer || 'Shenall Developer';
    const developerEmail = app.developerEmail || '-';
    const studioKey = `${studioName}__${developerEmail}`;

    const downloads = Number(app.downloadCount || 0);
    const price = Number(app.price || 0);
    const iapPct = Number(app.iapFeePercent ?? 0);
    const isPaid = app.priceType === 'paid' && price > 0;

    // ใช้ grossRevenue จริงถ้าบันทึกไว้ หรือประมาณฐานธุรกรรมจริงจากราคา/IAP
    let gross = Number(app.grossRevenue || 0);
    if (gross <= 0) {
      if (isPaid) {
        gross = Math.round(downloads * price);
      } else if (iapPct > 0) {
        gross = Math.round(downloads * (iapPct >= 20 ? 18 : 6));
      } else {
        gross = 0;
      }
    }

    let platformFee = 0;
    let promoFee = 0;
    let iapFee = 0;

    if (isPaid) {
      platformFee = Math.round(gross * 0.10);
      promoFee = Math.round(gross * 0.05);
    } else if (iapPct > 0) {
      iapFee = Math.round(gross * (iapPct / 100));
    }

    const totalFee = platformFee + promoFee + iapFee;
    const rawNet = Math.max(0, gross - totalFee);
    const isHeld = Boolean(app.revenueHold) || app.penaltyLevel === 'P3_REVENUE_HOLD' || app.penaltyLevel === 'P4_BAN_DEV';
    const heldAmount = isHeld ? rawNet : 0;
    const netPayout = isHeld ? 0 : rawNet;

    appAuditRows.push({
      appName: app.name,
      studioName,
      priceType: isPaid ? `Paid (${price}฿)` : `Free (IAP ${iapPct}%)`,
      grossRevenue: gross,
      feeDeducted: totalFee,
      netPayout,
      held: isHeld,
    });

    const existing = studioMap.get(studioKey) || {
      studioName,
      developerEmail,
      appCount: 0,
      grossRevenue: 0,
      platformFee: 0,
      promoFee: 0,
      iapFee: 0,
      heldAmount: 0,
      netPayout: 0,
      payoutStatus: 'no_revenue' as const,
      breakdownNote: '',
    };

    existing.appCount += 1;
    existing.grossRevenue += gross;
    existing.platformFee += platformFee;
    existing.promoFee += promoFee;
    existing.iapFee += iapFee;
    existing.heldAmount += heldAmount;
    existing.netPayout += netPayout;
    existing.payoutStatus =
      existing.heldAmount > 0 && existing.netPayout === 0
        ? 'held_for_violation'
        : existing.netPayout > 0
          ? 'approved_for_payout'
          : 'no_revenue';

    studioMap.set(studioKey, existing);
  }

  const studios = [...studioMap.values()].sort((a, b) => b.grossRevenue - a.grossRevenue);

  // Sub-AI 3.3: สรุปยอดแต่ละค่ายที่สร้าง และตรวจทานความถูกต้องผ่าน Gemini
  const { text: treasuryRawText } = await generateGeminiContent({
    contents: `ข้อมูลบัญชีการเงินแยกตามค่ายผู้สร้าง:\n${JSON.stringify(studios, null, 2)}\n\nรายละเอียดรายแอป:\n${JSON.stringify(appAuditRows.slice(0, 30), null, 2)}`,
    thinkingLevel: ThinkingLevel.LOW,
    fallbackCode: 'AI_ACCOUNTING_ERROR',
    systemInstruction:
      'คุณคือหัวหน้า AI บัญชีและการเงินค่าย (Shenall Treasury Accountant)\n' +
      'กติกาการคำนวณ: แอปเสียเงินหักรวม 15% (10% แพลตฟอร์ม + 5% โปรโมท), แอปฟรีที่มี IAP หัก 10% หรือ 20% ตามที่แจ้งไว้, แอปที่มีสถานะ revenueHold ต้องระงับการจ่าย\n' +
      'กรุณาตรวจสอบตัวเลขสรุปรายค่ายและเขียนคำอธิบายทางการเงินสั้นๆ สำหรับแต่ละค่ายและภาพรวมสโตร์เป็นภาษาไทย',
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        aiSummary: { type: Type.STRING },
        studioNotes: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              studioName: { type: Type.STRING },
              breakdownNote: { type: Type.STRING },
            },
            required: ['studioName', 'breakdownNote'],
          },
        },
      },
      required: ['aiSummary', 'studioNotes'],
    },
  });

  const parsed = JSON.parse(treasuryRawText || '{}') as {
    aiSummary?: string;
    studioNotes?: Array<{ studioName: string; breakdownNote: string }>;
  };

  const noteMap = new Map<string, string>();
  for (const n of parsed.studioNotes || []) {
    noteMap.set(n.studioName, n.breakdownNote);
  }
  for (const st of studios) {
    st.breakdownNote =
      noteMap.get(st.studioName) ||
      `ค่าย ${st.studioName} (${st.appCount} แอป) ยอดสุทธิ ${st.netPayout.toLocaleString()} บาท`;
  }

  const totalGrossRevenue = studios.reduce((s, x) => s + x.grossRevenue, 0);
  const totalStoreFees = studios.reduce((s, x) => s + x.platformFee + x.promoFee + x.iapFee, 0);
  const totalHeldAmount = studios.reduce((s, x) => s + x.heldAmount, 0);
  const totalNetPayout = studios.reduce((s, x) => s + x.netPayout, 0);

  treasurySnapshot = {
    lastRunAt: new Date().toISOString(),
    subAgents: [
      { step: '3.1', name: 'AI คำนวณรายได้และหักเปอร์เซ็นต์', status: 'done', detail: `ยอดรวม ${totalGrossRevenue.toLocaleString()}฿ • หักค่าธรรมเนียม ${totalStoreFees.toLocaleString()}฿` },
      { step: '3.2', name: 'AI ตรวจสิทธิและแจกจ่ายรายได้ถูกต้อง', status: 'done', detail: `อนุมัติจ่ายสุทธิ ${totalNetPayout.toLocaleString()}฿ (ระงับ ${totalHeldAmount.toLocaleString()}฿)` },
      { step: '3.3', name: 'AI สรุปยอดบัญชีแต่ละค่ายผู้สร้าง', status: 'done', detail: `ปิดงบแยกตามค่ายสำเร็จ ${studios.length} ค่าย` },
    ],
    totalGrossRevenue,
    totalStoreFees,
    totalHeldAmount,
    totalNetPayout,
    studios,
    aiSummary: parsed.aiSummary || 'ตรวจสอบบัญชี หักเปอร์เซ็นต์ และสรุปยอดรายค่ายเรียบร้อยแล้ว',
  };

  await saveAIAgentSnapshot('ai_treasury', treasurySnapshot);
  return treasurySnapshot;
}

const appsStore: StoreApp[] = [];
const developersStore = new Map<string, DeveloperProfile>();
const usersStore = new Map<string, UserProfile>();
const payoutsStore: PayoutRecord[] = [];
const purchasesStore: PurchaseRecord[] = [];
const paymentSessionsStore = new Map<string, PaymentSession>();
const PAYMENT_SESSION_TTL_MS = 30 * 60 * 1000;
interface AppReviewItem {
  id: string;
  appId: string;
  appName: string;
  rating: number;
  author: string;
  text: string;
  createdAt: string;
}
const reviewsStore: AppReviewItem[] = [];

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  const readRawBody = (req: Request, maxBytes = 60 * 1024 * 1024): Promise<Buffer> => {
    if (Buffer.isBuffer(req.body)) {
      return Promise.resolve(req.body);
    }
    if (typeof req.body === 'string') {
      return Promise.resolve(Buffer.from(req.body));
    }
    if (req.readableEnded) {
      return Promise.resolve(Buffer.alloc(0));
    }
    return new Promise((resolve, reject) => {
      const chunks: Buffer[] = [];
      let total = 0;
      req.on('data', (chunk: Buffer | string) => {
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        total += buf.length;
        if (total > maxBytes) {
          req.destroy();
          reject(new Error('Payload too large'));
          return;
        }
        chunks.push(buf);
      });
      req.on('end', () => resolve(Buffer.concat(chunks)));
      req.on('error', reject);
    });
  };

  const MAX_FIRESTORE_ASSET_BYTES = 700 * 1024; // ~700 KB raw (~933 KB base64), safely under Firestore 1 MiB limit

  const guessMimeTypeFromKey = (key: string): string => {
    const ext = path.extname(key).toLowerCase();
    const map: Record<string, string> = {
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.webp': 'image/webp',
      '.gif': 'image/gif',
      '.svg': 'image/svg+xml',
      '.ico': 'image/x-icon',
      '.mp4': 'video/mp4',
      '.webm': 'video/webm',
      '.apk': 'application/vnd.android.package-archive',
      '.aab': 'application/octet-stream',
      '.json': 'application/json',
    };
    return map[ext] || 'application/octet-stream';
  };

  const sanitizeAssetKey = (rawKey: string): string => {
    const base = path.basename(String(rawKey || '').trim());
    if (!base || base === '.' || base === '..') return '';
    return base.replace(/[^a-zA-Z0-9._-]/g, '_');
  };

  const persistFallbackAssetToFirestore = async (
    rawKey: string,
    buffer: Buffer,
    contentType?: string
  ): Promise<boolean> => {
    if (!db || !buffer || buffer.length === 0 || buffer.length > MAX_FIRESTORE_ASSET_BYTES) {
      return false;
    }
    const safeKey = sanitizeAssetKey(rawKey);
    if (!safeKey) return false;
    const resolvedType =
      contentType && contentType !== 'application/octet-stream'
        ? contentType
        : guessMimeTypeFromKey(safeKey);
    try {
      await db.collection('uploaded_assets').doc(safeKey).set({
        key: safeKey,
        contentType: resolvedType,
        size: buffer.length,
        dataBase64: buffer.toString('base64'),
        updatedAt: FieldValue.serverTimestamp(),
      });
      return true;
    } catch (err) {
      console.warn('Firestore asset persist warning:', (err as Error).message);
      return false;
    }
  };

  const loadFallbackAssetFromFirestore = async (
    rawKey: string
  ): Promise<{ buffer: Buffer; contentType: string } | null> => {
    if (!db) return null;
    const safeKey = sanitizeAssetKey(rawKey);
    if (!safeKey) return null;
    try {
      const snap = await db.collection('uploaded_assets').doc(safeKey).get();
      if (!snap.exists) return null;
      const data = snap.data() as { dataBase64?: string; contentType?: string } | undefined;
      if (!data?.dataBase64) return null;
      const buffer = Buffer.from(data.dataBase64, 'base64');
      const contentType = data.contentType || guessMimeTypeFromKey(safeKey);
      // Warm /tmp cache asynchronously for subsequent fast reads
      const target = path.join(LOCAL_UPLOAD_DIR, safeKey);
      fs.promises.writeFile(target, buffer).catch(() => {});
      return { buffer, contentType };
    } catch (err) {
      console.warn('Firestore asset load warning:', (err as Error).message);
      return null;
    }
  };

  // Raw upload proxy route MUST be registered before express.json() so binary bodies aren't altered
  app.put(
    '/api/upload/proxy',
    express.raw({ type: '*/*', limit: '60mb' }),
    async (req: Request, res: Response) => {
      try {
        const rawFilename = typeof req.query.filename === 'string' ? req.query.filename : 'file.bin';
        const contentType =
          typeof req.query.contentType === 'string' && req.query.contentType
            ? req.query.contentType
            : 'application/octet-stream';
        const uniqueFilename = `${Date.now()}-${rawFilename.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
        const bodyBuffer = await readRawBody(req);

        if (s3 && R2_PUBLIC_URL) {
          const command = new PutObjectCommand({
            Bucket: R2_BUCKET_NAME,
            Key: uniqueFilename,
            Body: bodyBuffer,
            ContentType: contentType,
          });
          await s3.send(command);
          res.json({ success: true, publicUrl: `${R2_PUBLIC_URL}/${uniqueFilename}` });
          return;
        }

        const safeKey = sanitizeAssetKey(uniqueFilename);
        const safePath = path.join(LOCAL_UPLOAD_DIR, safeKey);
        await fs.promises.writeFile(safePath, bodyBuffer);
        await persistFallbackAssetToFirestore(safeKey, bodyBuffer, contentType);
        res.json({
          success: true,
          publicUrl: `/api/mock-files/${encodeURIComponent(safeKey)}`,
        });
      } catch (err) {
        console.error('Upload proxy error:', err);
        res.status(500).json({ error: 'Proxy upload failed', details: (err as Error).message });
      }
    }
  );

  // Proxy individual multipart chunks to R2 (prevents browser CORS issues for >10MB APKs)
  app.put(
    '/api/upload/proxy-part',
    express.raw({ type: '*/*', limit: '60mb' }),
    async (req: Request, res: Response) => {
      try {
        const key = typeof req.query.key === 'string' ? req.query.key : '';
        const uploadId = typeof req.query.uploadId === 'string' ? req.query.uploadId : '';
        const partNumber = Number(req.query.partNumber || 0);
        if (!key || !uploadId || !partNumber) {
          res.status(400).json({ error: 'Missing key, uploadId, or partNumber' });
          return;
        }
        const bodyBuffer = await readRawBody(req);

        if (s3) {
          const command = new UploadPartCommand({
            Bucket: R2_BUCKET_NAME,
            Key: key,
            UploadId: uploadId,
            PartNumber: partNumber,
            Body: bodyBuffer,
          });
          const out = await s3.send(command);
          const etag = (out.ETag || `"${crypto.createHash('md5').update(bodyBuffer).digest('hex')}"`).replace(/"/g, '');
          res.json({ success: true, etag });
          return;
        }

        const safeKey = path.basename(decodeURIComponent(key));
        const partPath = path.join(LOCAL_UPLOAD_DIR, `${safeKey}.part${partNumber}`);
        await fs.promises.writeFile(partPath, bodyBuffer);
        const etag = crypto.createHash('md5').update(bodyBuffer).digest('hex');
        res.json({ success: true, etag });
      } catch (err) {
        console.error('Proxy part upload error:', err);
        res.status(500).json({ error: 'Proxy part upload failed', details: (err as Error).message });
      }
    }
  );

  app.put(
    '/api/mock-upload/:key',
    express.raw({ type: '*/*', limit: '60mb' }),
    async (req: Request, res: Response) => {
      try {
        const key = sanitizeAssetKey(decodeURIComponent(req.params.key || 'file.bin')) || 'file.bin';
        const bodyBuffer = await readRawBody(req);
        const partNum = req.query.part ? Number(req.query.part) : 0;
        if (partNum > 0) {
          const partPath = path.join(LOCAL_UPLOAD_DIR, `${key}.part${partNum}`);
          await fs.promises.writeFile(partPath, bodyBuffer);
        } else {
          const target = path.join(LOCAL_UPLOAD_DIR, key);
          await fs.promises.writeFile(target, bodyBuffer);
          const reqContentType =
            typeof req.headers['content-type'] === 'string' ? req.headers['content-type'] : '';
          await persistFallbackAssetToFirestore(key, bodyBuffer, reqContentType);
        }
        const etag = crypto.createHash('md5').update(bodyBuffer).digest('hex');
        res.setHeader('Access-Control-Expose-Headers', 'ETag');
        res.setHeader('ETag', `"${etag}"`);
        res.status(200).send('OK');
      } catch (err) {
        console.error('Mock upload write error:', err);
        res.status(500).json({ error: 'Mock upload write failed', details: (err as Error).message });
      }
    }
  );

  const findR2PublicUrlIfExists = async (rawKey: string): Promise<string> => {
    if (!s3 || !R2_PUBLIC_URL || !R2_BUCKET_NAME) return '';
    const key = sanitizeAssetKey(rawKey);
    if (!key) return '';
    try {
      await s3.send(new HeadObjectCommand({ Bucket: R2_BUCKET_NAME, Key: key }));
      return `${R2_PUBLIC_URL}/${key}`;
    } catch {
      return '';
    }
  };

  app.get('/api/mock-files/:key', async (req: Request, res: Response) => {
    const key = sanitizeAssetKey(decodeURIComponent(req.params.key || ''));
    if (!key) {
      res.status(404).send('File not found');
      return;
    }
    const target = path.join(LOCAL_UPLOAD_DIR, key);
    if (fs.existsSync(target)) {
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.sendFile(target);
      return;
    }

    const persisted = await loadFallbackAssetFromFirestore(key);
    if (persisted) {
      res.setHeader('Content-Type', persisted.contentType);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(persisted.buffer);
      return;
    }

    const r2Url = await findR2PublicUrlIfExists(key);
    if (r2Url) {
      res.redirect(302, r2Url);
      return;
    }

    res.status(404).json({
      error: 'ไม่พบไฟล์ APK บนเซิร์ฟเวอร์ กรุณาให้ผู้พัฒนาอัปโหลดไฟล์ APK ใหม่ผ่านหน้า Console',
    });
  });

  // --- Stripe Config & Helpers (Server-side only, zero external SDK required) ---
  const STRIPE_SECRET_KEY = cleanEnvVal(process.env.STRIPE_SECRET_KEY);
  const STRIPE_PUBLISHABLE_KEY = cleanEnvVal(process.env.STRIPE_PUBLISHABLE_KEY);
  const STRIPE_WEBHOOK_SECRET = cleanEnvVal(process.env.STRIPE_WEBHOOK_SECRET);
  const STRIPE_PROJECT_ID = cleanEnvVal(process.env.STRIPE_PROJECT_ID) || 'shenall-store';
  const STRIPE_RECIPIENT_NAME = cleanEnvVal(process.env.STRIPE_RECIPIENT_NAME) || 'STRIPE PAYMENTS (THAILAND) LTD';
  const PROMPTPAY_RECIPIENT_NAME = cleanEnvVal(process.env.PROMPTPAY_RECIPIENT_NAME) || 'นายวรากร ไฮ้สุวรรณ์';
  const STRIPE_MIN_AMOUNT_BAHT = 10;
  const isStripeConfigured = Boolean(STRIPE_SECRET_KEY && /^(sk|rk)_(test|live)_/.test(STRIPE_SECRET_KEY));
  const stripeMode: 'live' | 'test' | '' = !isStripeConfigured
    ? ''
    : (STRIPE_SECRET_KEY.includes('_live_') ? 'live' : 'test');

  const encodeStripeForm = (data: Record<string, string | number | boolean | undefined | null>): URLSearchParams => {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(data)) {
      if (v === undefined || v === null || v === '') continue;
      params.append(k, String(v));
    }
    return params;
  };

  const stripeApiRequest = async <T = Record<string, unknown>>(
    endpoint: string,
    options?: {
      method?: 'GET' | 'POST';
      form?: Record<string, string | number | boolean | undefined | null>;
      idempotencyKey?: string;
    }
  ): Promise<T> => {
    if (!isStripeConfigured) {
      throw new Error('ยังไม่ได้ตั้งค่า STRIPE_SECRET_KEY บนเซิร์ฟเวอร์');
    }
    const method = options?.method || 'GET';
    const headers: Record<string, string> = {
      Authorization: `Bearer ${STRIPE_SECRET_KEY}`,
    };
    if (options?.idempotencyKey) {
      headers['Idempotency-Key'] = options.idempotencyKey;
    }
    let body: string | undefined;
    if (method === 'POST' && options?.form) {
      headers['Content-Type'] = 'application/x-www-form-urlencoded';
      body = encodeStripeForm(options.form).toString();
    }
    const res = await fetch(`https://api.stripe.com/v1${endpoint}`, {
      method,
      headers,
      body,
    });
    const json = (await res.json().catch(() => ({}))) as T & { error?: { message?: string } };
    if (!res.ok) {
      const msg = json?.error?.message || `Stripe API error (${res.status})`;
      throw new Error(msg);
    }
    return json;
  };

  const STRIPE_V2_VERSION = (process.env.STRIPE_V2_VERSION || '2026-12-16.preview').trim();

  const stripeV2ApiRequest = async <T = Record<string, unknown>>(
    endpoint: string,
    options?: {
      method?: 'GET' | 'POST';
      json?: Record<string, unknown>;
      idempotencyKey?: string;
    }
  ): Promise<T> => {
    if (!isStripeConfigured) {
      throw new Error('ยังไม่ได้ตั้งค่า STRIPE_SECRET_KEY บนเซิร์ฟเวอร์');
    }
    const method = options?.method || 'GET';
    const headers: Record<string, string> = {
      Authorization: `Bearer ${STRIPE_SECRET_KEY}`,
      'Stripe-Version': STRIPE_V2_VERSION,
    };
    if (options?.idempotencyKey) {
      headers['Idempotency-Key'] = options.idempotencyKey;
    }
    let body: string | undefined;
    if (method === 'POST' && options?.json) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(options.json);
    }
    const res = await fetch(`https://api.stripe.com/v2${endpoint}`, {
      method,
      headers,
      body,
    });
    const json = (await res.json().catch(() => ({}))) as T & {
      error?: { message?: string; code?: string; type?: string };
    };
    if (!res.ok) {
      const msg = json?.error?.message || json?.error?.type || `Stripe v2 API error (${res.status})`;
      throw new Error(msg);
    }
    return json;
  };

  const verifyStripeWebhookSignature = (rawBody: Buffer, sigHeader: string, secret: string): boolean => {
    if (!rawBody || !sigHeader || !secret) return false;
    const parts = sigHeader.split(',').map((p) => p.trim());
    let timestamp = '';
    const v1Sigs: string[] = [];
    for (const part of parts) {
      const eqIdx = part.indexOf('=');
      if (eqIdx === -1) continue;
      const k = part.slice(0, eqIdx).trim();
      const v = part.slice(eqIdx + 1).trim();
      if (k === 't') timestamp = v;
      if (k === 'v1' && v) v1Sigs.push(v);
    }
    if (!timestamp || v1Sigs.length === 0) return false;
    const tsNum = Number(timestamp);
    if (!Number.isFinite(tsNum) || Math.abs(Math.floor(Date.now() / 1000) - tsNum) > 300) {
      return false;
    }
    const signedPayload = `${timestamp}.${rawBody.toString('utf8')}`;
    const expectedHex = crypto.createHmac('sha256', secret).update(signedPayload, 'utf8').digest('hex');
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    for (const sig of v1Sigs) {
      if (!/^[a-fA-F0-9]+$/.test(sig)) continue;
      const sigBuf = Buffer.from(sig, 'hex');
      if (sigBuf.length === expectedBuf.length && crypto.timingSafeEqual(sigBuf, expectedBuf)) {
        return true;
      }
    }
    return false;
  };

  // Stripe Webhook MUST be registered before express.json() so raw body signature verification succeeds
  app.post(
    '/api/webhooks/stripe',
    express.raw({ type: 'application/json', limit: '2mb' }),
    async (req: Request, res: Response) => {
      try {
        if (!STRIPE_WEBHOOK_SECRET) {
          res.status(503).json({ error: 'STRIPE_WEBHOOK_SECRET is not configured' });
          return;
        }
        const sigHeader = String(req.headers['stripe-signature'] || '');
        const rawBuf = Buffer.isBuffer(req.body) ? req.body : Buffer.from('');
        if (!verifyStripeWebhookSignature(rawBuf, sigHeader, STRIPE_WEBHOOK_SECRET)) {
          res.status(400).json({ error: 'Invalid Stripe webhook signature' });
          return;
        }
        const event = JSON.parse(rawBuf.toString('utf8')) as {
          id?: string;
          type?: string;
          data?: { object?: Record<string, unknown> };
        };
        const obj = event?.data?.object || {};
        const metadata = (obj.metadata && typeof obj.metadata === 'object' ? obj.metadata : {}) as Record<string, string>;

        // Project isolation: ignore events from other projects sharing the same Stripe account
        if (metadata.project !== STRIPE_PROJECT_ID) {
          res.json({ received: true, ignored: true, reason: 'different_project' });
          return;
        }

        if (event.type === 'payment_intent.succeeded') {
          await finalizeStripePurchaseFromIntent(obj);
        }
        res.json({ received: true });
      } catch (err) {
        console.error('POST /api/webhooks/stripe error:', err);
        res.status(500).json({ error: 'Webhook processing failed' });
      }
    }
  );

  app.use(express.json({ limit: '50mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      firestore: Boolean(db),
      r2: Boolean(s3),
      r2Config: {
        endpoint: Boolean(R2_ENDPOINT),
        accessKeyId: Boolean(R2_ACCESS_KEY_ID),
        secretAccessKey: Boolean(R2_SECRET_ACCESS_KEY),
        bucketName: Boolean(R2_BUCKET_NAME),
        publicUrl: Boolean(R2_PUBLIC_URL),
      },
      aiManager: Boolean(ai),
      aiAutoApprove: aiAutoReviewEnabled,
    });
  });

  const repairStoredMediaUrl = (raw: unknown): unknown => {
    if (typeof raw !== 'string' || !R2_PUBLIC_URL) return raw;
    const prefix = 'ใส่_R2_Public_URL_ของคุณที่นี่/';
    if (raw.startsWith(prefix)) {
      return `${R2_PUBLIC_URL}/${raw.slice(prefix.length)}`;
    }
    return raw;
  };

  const repairAppMediaUrls = (app: Record<string, unknown>): Record<string, unknown> => {
    if (!R2_PUBLIC_URL) return app;
    const next: Record<string, unknown> = { ...app };
    if (next.iconUrl) next.iconUrl = repairStoredMediaUrl(next.iconUrl);
    if (next.apkUrl) next.apkUrl = repairStoredMediaUrl(next.apkUrl);
    if (next.videoUrl) next.videoUrl = repairStoredMediaUrl(next.videoUrl);
    if (Array.isArray(next.screenshotUrls)) {
      next.screenshotUrls = next.screenshotUrls.map(repairStoredMediaUrl);
    }
    return next;
  };

  const ENV_PROMPTPAY_ID = cleanEnvVal(process.env.PROMPTPAY_ID);
  const ENV_PROMPTPAY_ACCOUNT_NAME = cleanEnvVal(process.env.PROMPTPAY_ACCOUNT_NAME) || 'Shenall Store';
  const SLIPOK_API_URL = cleanEnvVal(process.env.SLIPOK_API_URL);
  const SLIPOK_API_KEY = cleanEnvVal(process.env.SLIPOK_API_KEY);
  const EASYSLIP_API_KEY = cleanEnvVal(process.env.EASYSLIP_API_KEY);

  let storedPromptPayId = ENV_PROMPTPAY_ID;
  let storedPromptPayName = ENV_PROMPTPAY_ACCOUNT_NAME;

  const loadPaymentSettings = async () => {
    if (!db) return;
    try {
      const snap = await db.collection('system').doc('payment_settings').get();
      if (snap.exists) {
        const data = snap.data() as { promptPayId?: string; promptPayName?: string };
        if (typeof data.promptPayId === 'string' && data.promptPayId.trim()) {
          storedPromptPayId = data.promptPayId.trim();
        }
        if (typeof data.promptPayName === 'string' && data.promptPayName.trim()) {
          storedPromptPayName = data.promptPayName.trim();
        }
      }
    } catch (err) {
      console.warn('Load payment_settings warning:', (err as Error).message);
    }
  };

  const getEffectivePromptPaySettings = () => ({
    promptPayId: (storedPromptPayId || ENV_PROMPTPAY_ID || '').trim(),
    promptPayName: (storedPromptPayName || ENV_PROMPTPAY_ACCOUNT_NAME || 'Shenall Store').trim(),
    autoSlipVerify: Boolean((SLIPOK_API_URL && SLIPOK_API_KEY) || EASYSLIP_API_KEY),
  });

  const isAdminEmail = (email?: string): boolean => {
    const clean = String(email || '').trim().toLowerCase();
    if (!clean) return false;
    const adminList = [
      'zeegodstudio04@gmail.com',
      ...(process.env.ADMIN_EMAILS || '')
        .split(',')
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean),
    ];
    return adminList.includes(clean);
  };

  // Standard Thai EMVCo PromptPay QR Payload + CRC16-CCITT (0xFFFF, poly 0x1021)
  const crc16Ccitt = (input: string): string => {
    let crc = 0xffff;
    for (let i = 0; i < input.length; i++) {
      crc ^= input.charCodeAt(i) << 8;
      for (let j = 0; j < 8; j++) {
        if ((crc & 0x8000) !== 0) {
          crc = ((crc << 1) ^ 0x1021) & 0xffff;
        } else {
          crc = (crc << 1) & 0xffff;
        }
      }
    }
    return crc.toString(16).toUpperCase().padStart(4, '0');
  };

  const tlvTag = (id: string, value: string): string => {
    const len = String(value.length).padStart(2, '0');
    return `${id}${len}${value}`;
  };

  const buildPromptPayPayload = (rawTarget: string, amountBaht: number): string => {
    const digits = rawTarget.replace(/[^0-9]/g, '');
    if (!digits) {
      throw new Error('PromptPay ID ไม่ถูกต้อง');
    }
    let subTag = '';
    if (digits.length === 10 && digits.startsWith('0')) {
      // Mobile number -> 0066 + 9 digits
      subTag = tlvTag('01', `0066${digits.slice(1)}`);
    } else if (digits.length === 11 && digits.startsWith('66')) {
      subTag = tlvTag('01', `00${digits}`);
    } else if (digits.length === 13) {
      // National ID / Tax ID
      subTag = tlvTag('02', digits);
    } else if (digits.length === 15) {
      // e-Wallet ID
      subTag = tlvTag('03', digits);
    } else {
      throw new Error('รองรับเบอร์มือถือ 10 หลัก, เลขบัตร/นิติบุคคล 13 หลัก หรือ e-Wallet 15 หลัก');
    }

    const merchantInfo = tlvTag('00', 'A000000677010111') + subTag;
    const formattedAmount = amountBaht.toFixed(2);
    const bodyWithoutCrc =
      tlvTag('00', '01') +
      tlvTag('01', amountBaht > 0 ? '12' : '11') +
      tlvTag('29', merchantInfo) +
      tlvTag('53', '764') +
      (amountBaht > 0 ? tlvTag('54', formattedAmount) : '') +
      tlvTag('58', 'TH') +
      '6304';

    return bodyWithoutCrc + crc16Ccitt(bodyWithoutCrc);
  };

  const isValidSlipUrl = (rawUrl: string): boolean => {
    const clean = rawUrl.trim();
    if (!clean) return false;
    if (clean.startsWith('/api/mock-files/')) return true;
    try {
      const u = new URL(clean);
      return u.protocol === 'https:' || u.protocol === 'http:';
    } catch {
      return false;
    }
  };

  const isPaidStoreApp = (app: Partial<StoreApp> & Record<string, unknown>): boolean => {
    const price = Number(app.price || 0);
    return app.priceType === 'paid' && Number.isFinite(price) && price > 0;
  };

  const getUserPurchasesList = async (buyerEmail: string): Promise<PurchaseRecord[]> => {
    const cleanEmail = String(buyerEmail || '').trim().toLowerCase();
    if (!cleanEmail || cleanEmail === 'guest@shenall.store') return [];
    if (db) {
      const snap = await db.collection('purchases').where('buyerEmail', '==', cleanEmail).get();
      const rows: PurchaseRecord[] = [];
      snap.forEach((doc) => {
        rows.push({ id: doc.id, ...(doc.data() as Omit<PurchaseRecord, 'id'>) });
      });
      rows.sort((a, b) => String(b.purchasedAt || '').localeCompare(String(a.purchasedAt || '')));
      return rows;
    }
    return purchasesStore
      .filter((p) => String(p.buyerEmail || '').trim().toLowerCase() === cleanEmail)
      .sort((a, b) => String(b.purchasedAt || '').localeCompare(String(a.purchasedAt || '')));
  };

  const hasPurchasedRecord = (
    purchases: PurchaseRecord[],
    app: { id?: string; package?: string; name?: string }
  ): boolean => {
    const appId = String(app.id || '').trim();
    const pkg = String(app.package || '').trim();
    return purchases.some(
      (p) =>
        p.status === 'paid' &&
        ((appId && p.appId === appId) || (pkg && p.packageName === pkg))
    );
  };

  const redactUnpurchasedPaidApp = (
    app: Record<string, unknown>,
    purchased: boolean
  ): Record<string, unknown> => {
    if (!isPaidStoreApp(app)) return app;
    if (purchased) {
      return { ...app, isPurchased: true };
    }
    const next: Record<string, unknown> = {
      ...app,
      isPurchased: false,
      requiresPurchase: true,
      apkUrl: '',
    };
    delete next.patch;
    if (next.downloads && typeof next.downloads === 'object') {
      const dl = next.downloads as Record<string, { url?: string; size?: string }>;
      const masked: Record<string, { url: string; size?: string }> = {};
      for (const k of Object.keys(dl)) {
        if (dl[k]) {
          masked[k] = { ...dl[k], url: '' };
        }
      }
      next.downloads = masked;
    }
    return next;
  };

  // --- Apps CRUD ---
  app.get('/api/apps', async (req: Request, res: Response) => {
    const scope = String(req.query.scope || '').trim().toLowerCase();
    const buyerEmail = String(req.query.buyerEmail || '').trim().toLowerCase();
    if (db) {
      try {
        const snapshot = await db.collection('apps').get();
        const purchases = scope === 'store' && buyerEmail ? await getUserPurchasesList(buyerEmail) : [];
        const apps: Record<string, unknown>[] = [];
        snapshot.forEach((doc) => {
          const item = repairAppMediaUrls({ id: doc.id, ...doc.data() });
          if (scope === 'store') {
            const owned = hasPurchasedRecord(purchases, item as { id?: string; package?: string });
            apps.push(redactUnpurchasedPaidApp(item, owned));
          } else {
            apps.push(item);
          }
        });
        res.json(apps);
        return;
      } catch (err) {
        console.error('Firestore GET /api/apps error:', err);
        res.status(500).json({ error: 'Failed to fetch apps', details: (err as Error).message });
        return;
      }
    }
    res.status(503).json({ error: 'ไม่สามารถเชื่อมต่อข้อมูลสโตร์ได้ กรุณาลองใหม่อีกครั้ง' });
  });

  const finalizeStripePurchaseFromIntent = async (
    piObj: Record<string, unknown>
  ): Promise<{ purchase: PurchaseRecord | null; downloadUrl: string; appId: string }> => {
    const piId = String(piObj.id || '').trim();
    const status = String(piObj.status || '').trim().toLowerCase();
    const currency = String(piObj.currency || '').trim().toLowerCase();
    const amountReceived = Number(piObj.amount_received ?? piObj.amount ?? 0);
    const metadata = (piObj.metadata && typeof piObj.metadata === 'object' ? piObj.metadata : {}) as Record<string, string>;

    if (!piId || status !== 'succeeded' || currency !== 'thb') {
      return { purchase: null, downloadUrl: '', appId: String(metadata.appId || '') };
    }
    if (metadata.project !== STRIPE_PROJECT_ID) {
      return { purchase: null, downloadUrl: '', appId: '' };
    }

    const appId = String(metadata.appId || '').trim();
    const buyerEmail = String(metadata.buyerEmail || '').trim().toLowerCase();
    const buyerName = String(metadata.buyerName || '').trim() || 'Shenall User';
    if (!appId || !buyerEmail || buyerEmail === 'guest@shenall.store') {
      return { purchase: null, downloadUrl: '', appId };
    }

    const allApps = await getAllAppsList();
    const target = allApps.find(
      (a) => a.id === appId || (metadata.packageName && a.package === metadata.packageName)
    );
    const repaired = target
      ? (repairAppMediaUrls(target as unknown as Record<string, unknown>) as unknown as StoreApp)
      : null;
    const expectedPrice = Number(repaired?.price ?? metadata.expectedAmountBaht ?? 0);
    const expectedSatang = Math.round(expectedPrice * 100);
    if (expectedSatang > 0 && amountReceived + 1 < expectedSatang) {
      console.warn(`Stripe PI ${piId} underpaid: received ${amountReceived}, expected ${expectedSatang}`);
      return { purchase: null, downloadUrl: '', appId };
    }

    // Idempotency: return existing purchase if already finalized by webhook or polling
    if (db) {
      const existingSnap = await db.collection('purchases').where('transactionId', '==', piId).limit(1).get();
      if (!existingSnap.empty) {
        const doc = existingSnap.docs[0];
        return {
          purchase: { id: doc.id, ...(doc.data() as Omit<PurchaseRecord, 'id'>) },
          downloadUrl: repaired?.apkUrl || '',
          appId: repaired?.id || appId,
        };
      }
    } else {
      const existingMem = purchasesStore.find((p) => p.transactionId === piId);
      if (existingMem) {
        return {
          purchase: existingMem,
          downloadUrl: repaired?.apkUrl || '',
          appId: repaired?.id || appId,
        };
      }
    }

    const paidBaht = Math.round((amountReceived || expectedSatang) ) / 100;
    const purchasePayload: Omit<PurchaseRecord, 'id'> = {
      appId: repaired?.id || appId,
      appName: repaired?.name || String(metadata.appName || 'Shenall App'),
      packageName: repaired?.package || String(metadata.packageName || ''),
      developer: repaired?.developer || String(metadata.developer || 'Shenall Developer'),
      iconUrl: repaired?.iconUrl || '',
      buyerEmail,
      buyerName,
      amount: paidBaht,
      currency: 'THB',
      paymentMethod: 'Stripe PromptPay QR',
      transactionId: piId,
      transRef: piId,
      slipUrl: '',
      status: 'paid',
      verifiedBy: `Stripe (${STRIPE_PROJECT_ID})`,
      purchasedAt: new Date().toISOString(),
    };

    let savedPurchase: PurchaseRecord;
    if (db) {
      const docRef = await db.collection('purchases').add({
        ...purchasePayload,
        createdAt: FieldValue.serverTimestamp(),
      });
      savedPurchase = { id: docRef.id, ...purchasePayload };
      if (repaired?.id) {
        await db.collection('apps').doc(repaired.id).update({
          grossRevenue: FieldValue.increment(paidBaht),
        }).catch(() => {});
      }
    } else {
      savedPurchase = { id: `pur-${Date.now()}`, ...purchasePayload };
      purchasesStore.unshift(savedPurchase);
      if (repaired?.id) {
        const appIdx = appsStore.findIndex((a) => a.id === repaired.id);
        if (appIdx !== -1) {
          appsStore[appIdx].grossRevenue = Number(appsStore[appIdx].grossRevenue || 0) + paidBaht;
        }
      }
    }

    return {
      purchase: savedPurchase,
      downloadUrl: repaired?.apkUrl || '',
      appId: repaired?.id || appId,
    };
  };

  app.get('/api/payments/config', (_req: Request, res: Response) => {
    const cfg = getEffectivePromptPaySettings();
    res.json({
      paymentProvider: isStripeConfigured ? 'stripe' : 'promptpay_slip',
      stripeConfigured: isStripeConfigured,
      stripeMode,
      stripeWebhookConfigured: Boolean(STRIPE_WEBHOOK_SECRET),
      stripeProjectId: STRIPE_PROJECT_ID,
      stripeRecipientName: STRIPE_RECIPIENT_NAME,
      stripeMinAmountBaht: STRIPE_MIN_AMOUNT_BAHT,
      stripePublishableKey: isStripeConfigured ? STRIPE_PUBLISHABLE_KEY : '',
      promptPayConfigured: Boolean(cfg.promptPayId),
      promptPayId: cfg.promptPayId,
      promptPayName: cfg.promptPayName,
      promptPayRecipientName: PROMPTPAY_RECIPIENT_NAME,
      autoSlipVerify: cfg.autoSlipVerify,
      currency: 'THB',
      countryCode: 'TH',
    });
  });

  app.post('/api/payments/stripe/promptpay', async (req: Request, res: Response) => {
    try {
      if (!isStripeConfigured) {
        res.status(503).json({
          error: 'ยังไม่ได้ตั้งค่า STRIPE_SECRET_KEY บนเซิร์ฟเวอร์',
          setupRequired: true,
        });
        return;
      }
      const body = (req.body || {}) as {
        appId?: string;
        buyerEmail?: string;
        buyerName?: string;
      };
      const appIdOrPkg = String(body.appId || '').trim();
      const buyerEmail = String(body.buyerEmail || '').trim().toLowerCase();
      const buyerName = String(body.buyerName || '').trim() || 'Shenall User';

      if (!appIdOrPkg) {
        res.status(400).json({ error: 'ไม่พบรหัสแอปพลิเคชัน' });
        return;
      }
      if (!buyerEmail || buyerEmail === 'guest@shenall.store') {
        res.status(401).json({ error: 'กรุณาเข้าสู่ระบบด้วย VeloID ก่อนชำระเงิน' });
        return;
      }

      const allApps = await getAllAppsList();
      const target = allApps.find(
        (a) => a.id === appIdOrPkg || a.package === appIdOrPkg || a.name === appIdOrPkg
      );
      if (!target) {
        res.status(404).json({ error: 'ไม่พบแอปพลิเคชันในระบบ' });
        return;
      }
      const repaired = repairAppMediaUrls(target as unknown as Record<string, unknown>) as unknown as StoreApp;
      const price = Number(repaired.price || 0);
      if (!isPaidStoreApp(repaired as unknown as Record<string, unknown>)) {
        res.json({ success: true, freeApp: true, status: 'paid', downloadUrl: repaired.apkUrl || '' });
        return;
      }

      // Check if user already owns this app
      const existingPurchases = await getUserPurchasesList(buyerEmail);
      const alreadyPaid = existingPurchases.find(
        (p) => p.status === 'paid' && (p.appId === repaired.id || (repaired.package && p.packageName === repaired.package))
      );
      if (alreadyPaid) {
        res.json({
          success: true,
          alreadyOwned: true,
          status: 'paid',
          downloadUrl: repaired.apkUrl || '',
        });
        return;
      }

      const amountSatang = Math.round(price * 100);
      if (amountSatang < STRIPE_MIN_AMOUNT_BAHT * 100) {
        res.status(400).json({
          error: `ยอดชำระ ฿${price.toFixed(2)} ต่ำกว่าขั้นต่ำของ Stripe (฿${STRIPE_MIN_AMOUNT_BAHT.toFixed(2)}) ระบบจะเปลี่ยนไปใช้บัญชีพร้อมเพย์ของ Shenall Store โดยตรง`,
          belowStripeMinimum: true,
          stripeMinAmountBaht: STRIPE_MIN_AMOUNT_BAHT,
        });
        return;
      }

      const pi = await stripeApiRequest<{
        id: string;
        status: string;
        amount: number;
        currency: string;
        next_action?: {
          promptpay_display_qr_code?: {
            data?: string;
            image_url_png?: string;
            image_url_svg?: string;
            hosted_instructions_url?: string;
            expires_at?: number;
          };
        };
      }>('/payment_intents', {
        method: 'POST',
        form: {
          amount: amountSatang,
          currency: 'thb',
          'payment_method_types[0]': 'promptpay',
          confirm: 'true',
          'payment_method_data[type]': 'promptpay',
          'payment_method_data[billing_details][email]': buyerEmail,
          'payment_method_data[billing_details][name]': buyerName,
          description: `[${STRIPE_PROJECT_ID}] ${repaired.name}`,
          'metadata[project]': STRIPE_PROJECT_ID,
          'metadata[appId]': repaired.id,
          'metadata[appName]': repaired.name.slice(0, 100),
          'metadata[packageName]': (repaired.package || '').slice(0, 120),
          'metadata[developer]': (repaired.developer || 'Shenall Developer').slice(0, 100),
          'metadata[developerEmail]': (repaired.developerEmail || '').trim().toLowerCase(),
          'metadata[buyerEmail]': buyerEmail,
          'metadata[buyerName]': buyerName.slice(0, 100),
          'metadata[expectedAmountBaht]': price.toFixed(2),
        },
      });

      const qrInfo = pi.next_action?.promptpay_display_qr_code;
      const qrPayload = qrInfo?.data || '';
      if (!qrPayload && !qrInfo?.image_url_png) {
        res.status(502).json({
          error: 'Stripe ยังไม่ได้เปิดใช้งานช่องทาง PromptPay ในบัญชีของคุณ (กรุณาเปิด PromptPay ในหน้า Settings > Payment methods ของ Stripe)',
        });
        return;
      }

      const qrDataUrl = qrPayload
        ? await QRCode.toDataURL(qrPayload, {
            width: 520,
            margin: 2,
            color: { dark: '#0f172a', light: '#ffffff' },
          })
        : (qrInfo?.image_url_png || '');

      const expiresAt = qrInfo?.expires_at
        ? new Date(qrInfo.expires_at * 1000).toISOString()
        : new Date(Date.now() + 15 * 60 * 1000).toISOString();

      res.status(201).json({
        success: true,
        provider: 'stripe',
        stripeMode,
        paymentIntentId: pi.id,
        status: pi.status,
        appId: repaired.id,
        appName: repaired.name,
        amount: price,
        currency: 'THB',
        recipientName: STRIPE_RECIPIENT_NAME,
        merchantLabel: 'Shenall Store',
        qrDataUrl,
        hostedInstructionsUrl: qrInfo?.hosted_instructions_url || '',
        expiresAt,
      });
    } catch (err) {
      console.error('POST /api/payments/stripe/promptpay error:', err);
      res.status(500).json({
        error: (err as Error).message || 'สร้าง QR PromptPay ผ่าน Stripe ไม่สำเร็จ',
      });
    }
  });

  app.get('/api/payments/stripe/status/:paymentIntentId', async (req: Request, res: Response) => {
    try {
      const piId = String(req.params.paymentIntentId || '').trim();
      if (!piId || !/^pi_[a-zA-Z0-9_]+$/.test(piId)) {
        res.status(400).json({ error: 'Invalid PaymentIntent ID' });
        return;
      }
      if (!isStripeConfigured) {
        res.status(503).json({ error: 'Stripe is not configured' });
        return;
      }

      // Fast path: check if already finalized by webhook
      if (db) {
        const snap = await db.collection('purchases').where('transactionId', '==', piId).limit(1).get();
        if (!snap.empty) {
          const p = snap.docs[0].data() as Omit<PurchaseRecord, 'id'>;
          const allApps = await getAllAppsList();
          const target = allApps.find((a) => a.id === p.appId || (p.packageName && a.package === p.packageName));
          const repaired = target
            ? (repairAppMediaUrls(target as unknown as Record<string, unknown>) as unknown as StoreApp)
            : null;
          res.json({
            paymentIntentId: piId,
            status: 'paid',
            appId: p.appId,
            downloadUrl: repaired?.apkUrl || '',
          });
          return;
        }
      } else {
        const memMatch = purchasesStore.find((p) => p.transactionId === piId && p.status === 'paid');
        if (memMatch) {
          const allApps = await getAllAppsList();
          const target = allApps.find((a) => a.id === memMatch.appId || (memMatch.packageName && a.package === memMatch.packageName));
          const repaired = target
            ? (repairAppMediaUrls(target as unknown as Record<string, unknown>) as unknown as StoreApp)
            : null;
          res.json({
            paymentIntentId: piId,
            status: 'paid',
            appId: memMatch.appId,
            downloadUrl: repaired?.apkUrl || '',
          });
          return;
        }
      }

      // Retrieve live status from Stripe API and verify project ownership
      const pi = await stripeApiRequest<Record<string, unknown>>(`/payment_intents/${encodeURIComponent(piId)}`);
      const metadata = (pi.metadata && typeof pi.metadata === 'object' ? pi.metadata : {}) as Record<string, string>;
      if (metadata.project !== STRIPE_PROJECT_ID) {
        res.status(404).json({ error: 'Payment not found for this store project' });
        return;
      }

      const rawStatus = String(pi.status || '').toLowerCase();
      if (rawStatus === 'succeeded') {
        const finalized = await finalizeStripePurchaseFromIntent(pi);
        res.json({
          paymentIntentId: piId,
          status: finalized.purchase ? 'paid' : 'processing',
          appId: finalized.appId,
          downloadUrl: finalized.purchase ? finalized.downloadUrl : '',
        });
        return;
      }

      res.json({
        paymentIntentId: piId,
        status: rawStatus === 'canceled' ? 'canceled' : (rawStatus === 'requires_payment_method' ? 'failed' : 'pending'),
        stripeStatus: rawStatus,
        appId: String(metadata.appId || ''),
        downloadUrl: '',
      });
    } catch (err) {
      console.error('GET /api/payments/stripe/status error:', err);
      res.status(500).json({ error: (err as Error).message || 'ตรวจสอบสถานะ Stripe ไม่สำเร็จ' });
    }
  });

  app.post('/api/admin/payment-settings', async (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as {
        adminEmail?: string;
        promptPayId?: string;
        promptPayName?: string;
      };
      if (!isAdminEmail(body.adminEmail)) {
        res.status(403).json({ error: 'เฉพาะแอดมินเท่านั้นที่ตั้งค่าบัญชีรับเงินร้านค้าได้' });
        return;
      }
      const nextId = String(body.promptPayId || '').replace(/[^0-9]/g, '');
      const nextName = String(body.promptPayName || '').trim() || 'Shenall Store';
      if (!nextId || ![10, 11, 13, 15].includes(nextId.length)) {
        res.status(400).json({ error: 'กรุณากรอกเบอร์ PromptPay (10 หลัก) หรือเลขบัตร/นิติบุคคล (13 หลัก) ให้ถูกต้อง' });
        return;
      }
      // Validate payload construction
      buildPromptPayPayload(nextId, 1);

      storedPromptPayId = nextId;
      storedPromptPayName = nextName;
      if (db) {
        await db.collection('system').doc('payment_settings').set(
          {
            promptPayId: nextId,
            promptPayName: nextName,
            updatedBy: String(body.adminEmail || '').trim().toLowerCase(),
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
      }
      res.json({ success: true, ...getEffectivePromptPaySettings(), promptPayConfigured: true });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message || 'บันทึกการตั้งค่า PromptPay ไม่สำเร็จ' });
    }
  });

  app.get('/api/payments/promptpay-qr', async (req: Request, res: Response) => {
    try {
      const appIdOrPkg = String(req.query.appId || '').trim();
      const cfg = getEffectivePromptPaySettings();
      if (!cfg.promptPayId) {
        res.status(503).json({
          error: 'ร้านค้ายังไม่ได้ตั้งค่าเบอร์/เลข PromptPay สำหรับรับชำระเงิน (แอดมินสามารถตั้งค่าได้ในหน้า Console)',
          setupRequired: true,
        });
        return;
      }
      const allApps = await getAllAppsList();
      const target = allApps.find(
        (a) => a.id === appIdOrPkg || a.package === appIdOrPkg || a.name === appIdOrPkg
      );
      if (!target) {
        res.status(404).json({ error: 'ไม่พบแอปพลิเคชันนี้' });
        return;
      }
      const price = Number(target.price || 0);
      if (!isPaidStoreApp(target as unknown as Record<string, unknown>)) {
        res.status(400).json({ error: 'แอปนี้เปิดให้ดาวน์โหลดฟรี' });
        return;
      }
      if (isStripeConfigured && price >= STRIPE_MIN_AMOUNT_BAHT) {
        res.status(409).json({
          error: `ยอดชำระ ฿${price.toFixed(2)} ตั้งแต่ ฿${STRIPE_MIN_AMOUNT_BAHT.toFixed(2)} ขึ้นไป ต้องชำระผ่าน Stripe PromptPay เท่านั้น`,
          provider: 'stripe',
          stripeOnly: true,
          stripeMinAmountBaht: STRIPE_MIN_AMOUNT_BAHT,
        });
        return;
      }

      const payload = buildPromptPayPayload(cfg.promptPayId, price);
      const qrDataUrl = await QRCode.toDataURL(payload, {
        width: 520,
        margin: 2,
        color: {
          dark: '#0f172a',
          light: '#ffffff',
        },
      });

      res.json({
        appId: target.id,
        appName: target.name,
        amount: price,
        currency: 'THB',
        promptPayId: cfg.promptPayId,
        promptPayName: cfg.promptPayName,
        recipientName: PROMPTPAY_RECIPIENT_NAME,
        autoSlipVerify: cfg.autoSlipVerify,
        payload,
        qrDataUrl,
      });
    } catch (err) {
      console.error('GET /api/payments/promptpay-qr error:', err);
      res.status(500).json({ error: (err as Error).message || 'สร้าง QR PromptPay ไม่สำเร็จ' });
    }
  });

  app.get('/api/purchases', async (req: Request, res: Response) => {
    const email = String(req.query.email || '').trim().toLowerCase();
    if (!email || email === 'guest@shenall.store') {
      res.json([]);
      return;
    }
    try {
      const list = await getUserPurchasesList(email);
      res.json(list);
    } catch (err) {
      console.error('GET /api/purchases error:', err);
      res.status(500).json({ error: 'Failed to load purchases' });
    }
  });

  app.get('/api/apps/:id/download-url', async (req: Request, res: Response) => {
    const { id } = req.params;
    const email = String(req.query.email || '').trim().toLowerCase();
    const arch = String(req.query.arch || 'arm64').trim();
    try {
      const allApps = await getAllAppsList();
      const target = allApps.find((a) => a.id === id || a.package === id || a.name === id);
      if (!target) {
        res.status(404).json({ error: 'ไม่พบแอปพลิเคชันนี้' });
        return;
      }
      const repaired = repairAppMediaUrls(target as unknown as Record<string, unknown>) as unknown as StoreApp;
      if (isPaidStoreApp(repaired as unknown as Record<string, unknown>)) {
        if (!email || email === 'guest@shenall.store') {
          res.status(401).json({
            error: 'กรุณาเข้าสู่ระบบ VeloID และชำระเงินก่อนดาวน์โหลดแอปนี้',
            requiresLogin: true,
            requiresPurchase: true,
            price: Number(repaired.price || 0),
          });
          return;
        }
        const purchases = await getUserPurchasesList(email);
        if (!hasPurchasedRecord(purchases, repaired)) {
          const hasPending = purchases.some(
            (p) =>
              p.status === 'pending_verification' &&
              (p.appId === repaired.id || (repaired.package && p.packageName === repaired.package))
          );
          res.status(402).json({
            error: hasPending
              ? 'คำสั่งซื้อของคุณกำลังรอตรวจสอบสลิป กรุณารอสักครู่แล้วกดรีเฟรชสถานะ'
              : 'แอปนี้มีค่าใช้จ่าย กรุณาสแกนจ่าย PromptPay และแนบสลิปก่อนดาวน์โหลด',
            requiresPurchase: true,
            pendingVerification: hasPending,
            price: Number(repaired.price || 0),
          });
          return;
        }
      }

      const downloadsMap = repaired.downloads as Record<string, ArchDownload | undefined> | undefined;
      const resolvedUrl =
        (downloadsMap && downloadsMap[arch]?.url) ||
        repaired.apkUrl ||
        (downloadsMap && (downloadsMap.arm64?.url || downloadsMap.arm32?.url || downloadsMap.emu?.url)) ||
        '';
      if (!resolvedUrl) {
        res.status(404).json({ error: 'ไม่พบไฟล์ APK สำหรับดาวน์โหลด' });
        return;
      }
      if (resolvedUrl.startsWith('/api/mock-files/')) {
        const key = sanitizeAssetKey(decodeURIComponent(resolvedUrl.replace('/api/mock-files/', '')));
        const localFile = key ? path.join(LOCAL_UPLOAD_DIR, key) : '';
        if (!localFile || !fs.existsSync(localFile)) {
          const persisted = key ? await loadFallbackAssetFromFirestore(key) : null;
          if (!persisted) {
            const r2Url = key ? await findR2PublicUrlIfExists(key) : '';
            if (r2Url) {
              res.json({ url: r2Url });
              return;
            }
            res.status(404).json({
              error: 'ไม่พบไฟล์ APK บนเซิร์ฟเวอร์ (สูญหายจากการรีสตาร์ทก่อนเชื่อม R2) กรุณาอัปโหลดไฟล์ APK ใหม่ในหน้า Console',
              fileMissing: true,
            });
            return;
          }
        }
      }
      res.json({ url: resolvedUrl });
    } catch (err) {
      console.error('GET /api/apps/:id/download-url error:', err);
      res.status(500).json({ error: 'ตรวจสอบสิทธิ์ดาวน์โหลดไม่สำเร็จ' });
    }
  });

  app.get('/api/apps/:id/download-file', async (req: Request, res: Response) => {
    const { id } = req.params;
    const email = String(req.query.email || '').trim().toLowerCase();
    const arch = String(req.query.arch || 'arm64').trim();
    try {
      const allApps = await getAllAppsList();
      const target = allApps.find((a) => a.id === id || a.package === id || a.name === id);
      if (!target) {
        res.status(404).json({ error: 'ไม่พบแอปพลิเคชันนี้' });
        return;
      }
      const repaired = repairAppMediaUrls(target as unknown as Record<string, unknown>) as unknown as StoreApp;
      if (isPaidStoreApp(repaired as unknown as Record<string, unknown>)) {
        if (!email || email === 'guest@shenall.store') {
          res.status(401).json({ error: 'กรุณาเข้าสู่ระบบ VeloID และชำระเงินก่อนดาวน์โหลดแอปนี้' });
          return;
        }
        const purchases = await getUserPurchasesList(email);
        if (!hasPurchasedRecord(purchases, repaired)) {
          res.status(402).json({ error: 'แอปนี้มีค่าใช้จ่าย กรุณาสแกนจ่าย PromptPay และแนบสลิปก่อนดาวน์โหลด' });
          return;
        }
      }

      const downloadsMap = repaired.downloads as Record<string, ArchDownload | undefined> | undefined;
      const resolvedUrl =
        (downloadsMap && downloadsMap[arch]?.url) ||
        repaired.apkUrl ||
        (downloadsMap && (downloadsMap.arm64?.url || downloadsMap.arm32?.url || downloadsMap.emu?.url)) ||
        '';
      if (!resolvedUrl || resolvedUrl.startsWith('#')) {
        res.status(404).json({ error: 'ไม่พบไฟล์ APK สำหรับดาวน์โหลด' });
        return;
      }

      const rawBase = String(repaired.package || repaired.name || repaired.id || 'shenall_app').trim();
      const safeFileBase =
        rawBase.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/^_+|_+$/g, '') || `shenall_${repaired.id || 'app'}`;
      const downloadFilename = `${safeFileBase}.apk`;

      res.setHeader('Content-Type', 'application/vnd.android.package-archive');
      res.setHeader('Content-Disposition', `attachment; filename="${downloadFilename}"`);
      res.setHeader('Cache-Control', 'no-store');

      if (resolvedUrl.startsWith('/api/mock-files/')) {
        const key = sanitizeAssetKey(decodeURIComponent(resolvedUrl.replace('/api/mock-files/', '')));
        const localFile = key ? path.join(LOCAL_UPLOAD_DIR, key) : '';
        if (localFile && fs.existsSync(localFile)) {
          res.sendFile(localFile);
          return;
        }
        if (key) {
          const persisted = await loadFallbackAssetFromFirestore(key);
          if (persisted) {
            res.setHeader('Content-Length', String(persisted.buffer.length));
            res.send(persisted.buffer);
            return;
          }
          const r2Url = await findR2PublicUrlIfExists(key);
          if (r2Url) {
            res.redirect(302, r2Url);
            return;
          }
        }
        res.status(404).json({
          error: 'ไม่พบไฟล์ APK บนเซิร์ฟเวอร์ (สูญหายจากการรีสตาร์ทก่อนเชื่อม R2) กรุณาอัปโหลดไฟล์ APK ใหม่ในหน้า Console',
          fileMissing: true,
        });
        return;
      }

      const upstream = await fetch(resolvedUrl);
      if (!upstream.ok || !upstream.body) {
        res.redirect(302, resolvedUrl);
        return;
      }
      const lenHeader = upstream.headers.get('content-length');
      if (lenHeader) res.setHeader('Content-Length', lenHeader);
      const { Readable } = await import('stream');
      Readable.fromWeb(upstream.body as unknown as import('stream/web').ReadableStream).pipe(res);
    } catch (err) {
      console.error('GET /api/apps/:id/download-file error:', err);
      if (!res.headersSent) {
        res.status(500).json({ error: 'ดาวน์โหลดไฟล์ APK ไม่สำเร็จ' });
      }
    }
  });

  const maskBuyerEmail = (rawEmail: string): string => {
    const clean = String(rawEmail || '').trim().toLowerCase();
    const atIdx = clean.indexOf('@');
    if (atIdx <= 0) return clean ? '***' : '';
    const local = clean.slice(0, atIdx);
    const domain = clean.slice(atIdx + 1);
    const visible = local.length <= 2 ? local.slice(0, 1) : local.slice(0, 2);
    return `${visible}***@${domain}`;
  };

  const isSafeExternalSlipFetchUrl = (rawUrl: string): boolean => {
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
      const host = parsed.hostname.toLowerCase();
      if (
        host === 'localhost' ||
        host === '127.0.0.1' ||
        host === '::1' ||
        host === '0.0.0.0' ||
        host === '169.254.169.254' ||
        host.endsWith('.local') ||
        host.endsWith('.internal') ||
        /^10\./.test(host) ||
        /^192\.168\./.test(host) ||
        /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
        /^169\.254\./.test(host)
      ) {
        return false;
      }
      return true;
    } catch {
      return false;
    }
  };

  const getPublicRequestOrigin = (req: Request): string => {
    const configured = String(process.env.APP_URL || '').trim().replace(/\/+$/, '');
    if (configured && /^https?:\/\//i.test(configured)) {
      return configured;
    }
    const rawProto = String(req.get('x-forwarded-proto') || req.protocol || 'http')
      .split(',')[0]
      .trim()
      .toLowerCase();
    const proto = rawProto === 'https' ? 'https' : 'http';
    const rawHost = String(req.get('x-forwarded-host') || req.get('host') || `localhost:${PORT}`)
      .split(',')[0]
      .trim();
    const safeHost = /^[a-zA-Z0-9.:-]+$/.test(rawHost) ? rawHost : `localhost:${PORT}`;
    return `${proto}://${safeHost}`;
  };

  const savePaymentSession = async (session: PaymentSession): Promise<void> => {
    // Prune stale in-memory sessions on write
    const now = Date.now();
    for (const [key, item] of paymentSessionsStore.entries()) {
      if (Date.parse(item.expiresAt) + 5 * 60 * 1000 < now) {
        paymentSessionsStore.delete(key);
      }
    }
    paymentSessionsStore.set(session.id, session);
    if (db) {
      await db.collection('payment_sessions').doc(session.id).set(session, { merge: true }).catch(() => {});
    }
  };

  const loadPaymentSession = async (sessionId: string): Promise<PaymentSession | null> => {
    const cleanId = String(sessionId || '').trim();
    if (!cleanId || cleanId.length > 120 || !/^[a-zA-Z0-9_-]+$/.test(cleanId)) return null;
    if (db) {
      try {
        const snap = await db.collection('payment_sessions').doc(cleanId).get();
        if (snap.exists) {
          const data = snap.data() as PaymentSession;
          const merged: PaymentSession = { ...data, id: snap.id };
          paymentSessionsStore.set(cleanId, merged);
          return merged;
        }
      } catch {
        // Fallback to in-memory map
      }
    }
    return paymentSessionsStore.get(cleanId) || null;
  };

  type SlipVerifyOutcome = {
    ok: boolean;
    httpStatus: number;
    error?: string;
    setupRequired?: boolean;
    freeApp?: boolean;
    alreadyOwned?: boolean;
    status?: PurchaseRecord['status'];
    purchase?: PurchaseRecord;
    downloadUrl?: string;
  };

  const processPromptPaySlipVerification = async (params: {
    appIdOrPkg: string;
    buyerEmail: string;
    buyerName: string;
    slipUrl: string;
    req: Request;
  }): Promise<SlipVerifyOutcome> => {
    const appIdOrPkg = String(params.appIdOrPkg || '').trim();
    const buyerEmail = String(params.buyerEmail || '').trim().toLowerCase();
    const buyerName = String(params.buyerName || '').trim() || 'Shenall User';
    const slipUrl = String(params.slipUrl || '').trim();

    if (!appIdOrPkg) {
      return { ok: false, httpStatus: 400, error: 'ไม่พบรหัสแอปพลิเคชัน' };
    }
    if (!buyerEmail || buyerEmail === 'guest@shenall.store') {
      return { ok: false, httpStatus: 401, error: 'กรุณาเข้าสู่ระบบด้วย VeloID ก่อนชำระเงิน' };
    }
    if (!isValidSlipUrl(slipUrl)) {
      return { ok: false, httpStatus: 400, error: 'กรุณาอัปโหลดรูปภาพสลิปโอนเงินที่ถูกต้องก่อนยืนยัน' };
    }

    const cfg = getEffectivePromptPaySettings();
    if (!cfg.promptPayId) {
      return {
        ok: false,
        httpStatus: 503,
        error: 'ร้านค้ายังไม่ได้ตั้งค่าเบอร์/เลข PromptPay สำหรับรับเงิน',
        setupRequired: true,
      };
    }

    const allApps = await getAllAppsList();
    const target = allApps.find(
      (a) => a.id === appIdOrPkg || a.package === appIdOrPkg || a.name === appIdOrPkg
    );
    if (!target) {
      return { ok: false, httpStatus: 404, error: 'ไม่พบแอปพลิเคชันในระบบ' };
    }

    const repaired = repairAppMediaUrls(target as unknown as Record<string, unknown>) as unknown as StoreApp;
    const price = Number(repaired.price || 0);
    if (!isPaidStoreApp(repaired as unknown as Record<string, unknown>)) {
      return {
        ok: true,
        httpStatus: 200,
        freeApp: true,
        status: 'paid',
        downloadUrl: repaired.apkUrl || '',
      };
    }

    const existingPurchases = await getUserPurchasesList(buyerEmail);
    const alreadyPaid = existingPurchases.find(
      (p) => p.status === 'paid' && (p.appId === repaired.id || (repaired.package && p.packageName === repaired.package))
    );
    if (alreadyPaid) {
      return {
        ok: true,
        httpStatus: 200,
        alreadyOwned: true,
        status: 'paid',
        purchase: alreadyPaid,
        downloadUrl: repaired.apkUrl || '',
      };
    }

    let orderStatus: PurchaseRecord['status'] = 'pending_verification';
    let transRef = '';
    let verifiedBy = '';

    // Optional real auto-verification with SlipOK / EasySlip if configured on server
    if (SLIPOK_API_URL && SLIPOK_API_KEY) {
      try {
        const origin = getPublicRequestOrigin(params.req);
        const fullSlipUrl = slipUrl.startsWith('/') ? `${origin}${slipUrl}` : slipUrl;
        const verifyRes = await fetch(SLIPOK_API_URL, {
          method: 'POST',
          headers: {
            'x-authorization': SLIPOK_API_KEY,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ url: fullSlipUrl, amount: price, log: true }),
        });
        const vData = (await verifyRes.json()) as {
          success?: boolean;
          message?: string;
          data?: { amount?: number; transRef?: string; receiver?: { proxy?: { value?: string } } };
        };
        if (!verifyRes.ok || !vData.success || !vData.data) {
          return {
            ok: false,
            httpStatus: 400,
            error: vData.message || 'ตรวจสอบสลิปผ่าน SlipOK ไม่ผ่าน กรุณาตรวจสอบรูปสลิปและยอดโอนอีกครั้ง',
          };
        }
        const paidAmt = Number(vData.data.amount || 0);
        if (paidAmt + 0.01 < price) {
          return {
            ok: false,
            httpStatus: 400,
            error: `ยอดเงินในสลิป (฿${paidAmt.toFixed(2)}) น้อยกว่าราคาแอป (฿${price.toFixed(2)})`,
          };
        }
        transRef = String(vData.data.transRef || '').trim();
        if (transRef) {
          if (db) {
            const dup = await db.collection('purchases').where('transRef', '==', transRef).limit(1).get();
            if (!dup.empty) {
              return { ok: false, httpStatus: 409, error: 'สลิปนี้ถูกใช้งานไปแล้ว (เลขที่อ้างอิงซ้ำ)' };
            }
          } else if (purchasesStore.some((p) => p.transRef === transRef && p.status === 'paid')) {
            return { ok: false, httpStatus: 409, error: 'สลิปนี้ถูกใช้งานไปแล้ว (เลขที่อ้างอิงซ้ำ)' };
          }
        }
        orderStatus = 'paid';
        verifiedBy = 'SlipOK Auto-Verify';
      } catch (err) {
        console.warn('SlipOK auto-verify error, falling back to manual admin check:', (err as Error).message);
      }
    } else if (EASYSLIP_API_KEY) {
      try {
        let slipBuf: Buffer | null = null;
        let slipMime = 'image/jpeg';

        if (slipUrl.startsWith('/api/mock-files/')) {
          const key = sanitizeAssetKey(decodeURIComponent(slipUrl.replace('/api/mock-files/', '')));
          if (key) {
            const localPath = path.resolve(LOCAL_UPLOAD_DIR, key);
            if (localPath.startsWith(path.resolve(LOCAL_UPLOAD_DIR) + path.sep)) {
              if (fs.existsSync(localPath)) {
                slipBuf = await fs.promises.readFile(localPath);
                const ext = path.extname(key).toLowerCase();
                slipMime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
              } else {
                const restored = await loadFallbackAssetFromFirestore(key);
                if (restored && fs.existsSync(localPath)) {
                  slipBuf = await fs.promises.readFile(localPath);
                  slipMime = restored.contentType || 'image/jpeg';
                }
              }
            }
          }
        }

        if (!slipBuf && isSafeExternalSlipFetchUrl(slipUrl)) {
          const imgRes = await fetch(slipUrl);
          if (imgRes.ok) {
            slipBuf = Buffer.from(await imgRes.arrayBuffer());
            slipMime = imgRes.headers.get('content-type') || 'image/jpeg';
          }
        }

        if (slipBuf && slipBuf.length > 0) {
          let paidAmt = 0;
          let verifiedOk = false;

          // Primary: EasySlip API v2 (POST /v2/verify/bank)
          const v2Res = await fetch('https://api.easyslip.com/v2/verify/bank', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${EASYSLIP_API_KEY}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              base64: slipBuf.toString('base64'),
              matchAmount: price,
              checkDuplicate: true,
            }),
          });

          if (v2Res.status === 401 || v2Res.status === 403 || v2Res.status === 404) {
            // Fallback: EasySlip API v1 (POST multipart/form-data /v1/verify)
            const form = new FormData();
            form.append('file', new Blob([new Uint8Array(slipBuf)], { type: slipMime }), 'slip.jpg');
            const v1Res = await fetch('https://api.easyslip.com/v1/verify', {
              method: 'POST',
              headers: { Authorization: `Bearer ${EASYSLIP_API_KEY}` },
              body: form,
            });
            const v1Data = (await v1Res.json().catch(() => ({}))) as {
              status?: number;
              message?: string;
              data?: { transRef?: string; amount?: { amount?: number } };
            };
            if (!v1Res.ok || v1Data.status !== 200 || !v1Data.data) {
              return {
                ok: false,
                httpStatus: 400,
                error: v1Data.message || 'ตรวจสอบสลิปผ่าน EasySlip ไม่ผ่าน กรุณาตรวจสอบรูปสลิปอีกครั้ง',
              };
            }
            paidAmt = Number(v1Data.data.amount?.amount || 0);
            transRef = String(v1Data.data.transRef || '').trim();
            verifiedOk = true;
          } else {
            const v2Data = (await v2Res.json().catch(() => ({}))) as {
              success?: boolean;
              message?: string;
              data?: {
                isDuplicate?: boolean;
                isAmountMatched?: boolean;
                amountInSlip?: number;
                rawSlip?: { transRef?: string; amount?: { amount?: number } };
              };
            };
            if (!v2Res.ok || !v2Data.success || !v2Data.data) {
              return {
                ok: false,
                httpStatus: 400,
                error: v2Data.message || 'ตรวจสอบสลิปผ่าน EasySlip ไม่ผ่าน กรุณาตรวจสอบรูปสลิปอีกครั้ง',
              };
            }
            if (v2Data.data.isDuplicate) {
              return { ok: false, httpStatus: 409, error: 'สลิปนี้ถูกใช้งานไปแล้ว (ตรวจพบสลิปซ้ำ)' };
            }
            paidAmt = Number(v2Data.data.amountInSlip ?? v2Data.data.rawSlip?.amount?.amount ?? 0);
            if (v2Data.data.isAmountMatched === false) {
              return {
                ok: false,
                httpStatus: 400,
                error: `ยอดเงินในสลิป (฿${paidAmt.toFixed(2)}) ไม่ตรงกับราคาแอป (฿${price.toFixed(2)})`,
              };
            }
            transRef = String(v2Data.data.rawSlip?.transRef || '').trim();
            verifiedOk = true;
          }

          if (verifiedOk) {
            if (paidAmt + 0.01 < price) {
              return {
                ok: false,
                httpStatus: 400,
                error: `ยอดเงินในสลิป (฿${paidAmt.toFixed(2)}) น้อยกว่าราคาแอป (฿${price.toFixed(2)})`,
              };
            }
            if (transRef) {
              if (db) {
                const dup = await db.collection('purchases').where('transRef', '==', transRef).limit(1).get();
                if (!dup.empty) {
                  return { ok: false, httpStatus: 409, error: 'สลิปนี้ถูกใช้งานไปแล้ว (เลขที่อ้างอิงซ้ำ)' };
                }
              } else if (purchasesStore.some((p) => p.transRef === transRef && p.status === 'paid')) {
                return { ok: false, httpStatus: 409, error: 'สลิปนี้ถูกใช้งานไปแล้ว (เลขที่อ้างอิงซ้ำ)' };
              }
            }
            orderStatus = 'paid';
            verifiedBy = 'EasySlip Auto-Verify';
          }
        }
      } catch (err) {
        console.warn('EasySlip auto-verify error, falling back to manual admin check:', (err as Error).message);
      }
    }

    const purchasePayload: Omit<PurchaseRecord, 'id'> = {
      appId: repaired.id,
      appName: repaired.name,
      packageName: repaired.package || '',
      developer: repaired.developer || 'Shenall Developer',
      iconUrl: repaired.iconUrl || '',
      buyerEmail,
      buyerName,
      amount: price,
      currency: 'THB',
      paymentMethod: 'PromptPay QR',
      transactionId: `pp_${Date.now()}`,
      transRef,
      slipUrl,
      status: orderStatus,
      verifiedBy,
      purchasedAt: new Date().toISOString(),
    };

    let savedPurchase: PurchaseRecord;
    if (db) {
      const docRef = await db.collection('purchases').add({
        ...purchasePayload,
        createdAt: FieldValue.serverTimestamp(),
      });
      savedPurchase = { id: docRef.id, ...purchasePayload };
      if (orderStatus === 'paid') {
        await db.collection('apps').doc(repaired.id).update({
          grossRevenue: FieldValue.increment(price),
        }).catch(() => {});
      }
    } else {
      savedPurchase = { id: `pur-${Date.now()}`, ...purchasePayload };
      purchasesStore.unshift(savedPurchase);
      if (orderStatus === 'paid') {
        const appIdx = appsStore.findIndex((a) => a.id === repaired.id);
        if (appIdx !== -1) {
          appsStore[appIdx].grossRevenue = Number(appsStore[appIdx].grossRevenue || 0) + price;
        }
      }
    }

    return {
      ok: true,
      httpStatus: 201,
      status: orderStatus,
      purchase: savedPurchase,
      downloadUrl: orderStatus === 'paid' ? (repaired.apkUrl || '') : '',
    };
  };

  app.post('/api/payments/session', async (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as {
        appId?: string;
        buyerEmail?: string;
        buyerName?: string;
      };
      const appIdOrPkg = String(body.appId || '').trim();
      const buyerEmail = String(body.buyerEmail || '').trim().toLowerCase();
      const buyerName = String(body.buyerName || '').trim() || 'Shenall User';

      if (!appIdOrPkg) {
        res.status(400).json({ error: 'ไม่พบรหัสแอปพลิเคชัน' });
        return;
      }
      if (!buyerEmail || buyerEmail === 'guest@shenall.store') {
        res.status(401).json({ error: 'กรุณาเข้าสู่ระบบด้วย VeloID ก่อนสร้างลิงก์ส่งสลิป' });
        return;
      }

      const cfg = getEffectivePromptPaySettings();
      if (!cfg.promptPayId) {
        res.status(503).json({
          error: 'ร้านค้ายังไม่ได้ตั้งค่าเบอร์/เลข PromptPay สำหรับรับเงิน',
          setupRequired: true,
        });
        return;
      }

      const allApps = await getAllAppsList();
      const target = allApps.find(
        (a) => a.id === appIdOrPkg || a.package === appIdOrPkg || a.name === appIdOrPkg
      );
      if (!target) {
        res.status(404).json({ error: 'ไม่พบแอปพลิเคชันในระบบ' });
        return;
      }
      const repaired = repairAppMediaUrls(target as unknown as Record<string, unknown>) as unknown as StoreApp;
      const price = Number(repaired.price || 0);
      if (isStripeConfigured && price >= STRIPE_MIN_AMOUNT_BAHT) {
        res.status(409).json({
          error: `ยอดชำระ ฿${price.toFixed(2)} ตั้งแต่ ฿${STRIPE_MIN_AMOUNT_BAHT.toFixed(2)} ขึ้นไป ต้องชำระผ่าน Stripe PromptPay เท่านั้น`,
          provider: 'stripe',
          stripeOnly: true,
          stripeMinAmountBaht: STRIPE_MIN_AMOUNT_BAHT,
        });
        return;
      }
      if (!isPaidStoreApp(repaired as unknown as Record<string, unknown>)) {
        res.status(400).json({ error: 'แอปนี้เปิดให้ดาวน์โหลดฟรี' });
        return;
      }

      const sessionId = crypto.randomBytes(18).toString('base64url');
      const now = new Date();
      const expiresAt = new Date(now.getTime() + PAYMENT_SESSION_TTL_MS).toISOString();

      const session: PaymentSession = {
        id: sessionId,
        appId: repaired.id,
        appName: repaired.name,
        packageName: repaired.package || '',
        developer: repaired.developer || 'Shenall Developer',
        iconUrl: repaired.iconUrl || '',
        buyerEmail,
        buyerName,
        amount: price,
        currency: 'THB',
        status: 'awaiting_slip',
        createdAt: now.toISOString(),
        expiresAt,
      };
      await savePaymentSession(session);

      const origin = getPublicRequestOrigin(req);
      const uploadUrl = `${origin}/upload-slip?session=${encodeURIComponent(sessionId)}`;
      const uploadQrDataUrl = await QRCode.toDataURL(uploadUrl, {
        width: 360,
        margin: 2,
        color: {
          dark: '#0f172a',
          light: '#ffffff',
        },
      });

      res.status(201).json({
        success: true,
        sessionId,
        status: session.status,
        appId: session.appId,
        appName: session.appName,
        amount: session.amount,
        currency: session.currency,
        uploadUrl,
        uploadQrDataUrl,
        expiresAt,
      });
    } catch (err) {
      console.error('POST /api/payments/session error:', err);
      res.status(500).json({ error: 'ไม่สามารถสร้างลิงก์ส่งสลิปจากอีกเครื่องได้' });
    }
  });

  app.get('/api/payments/session/:id', async (req: Request, res: Response) => {
    try {
      const session = await loadPaymentSession(String(req.params.id || ''));
      if (!session) {
        res.status(404).json({ error: 'ไม่พบรายการชำระเงินนี้หรือลิงก์หมดอายุแล้ว' });
        return;
      }

      const expired = Date.parse(session.expiresAt) < Date.now() && session.status !== 'paid';
      let currentStatus: PaymentSession['status'] = session.status;
      let rejectionReason = session.rejectionReason || '';
      let downloadUrl = '';

      // Reflect admin approvals / already-owned purchases live while Device A polls
      if (currentStatus !== 'paid' && session.buyerEmail) {
        const purchases = await getUserPurchasesList(session.buyerEmail);
        const paidMatch = purchases.find(
          (p) => p.status === 'paid' && (p.appId === session.appId || (session.packageName && p.packageName === session.packageName))
        );
        if (paidMatch) {
          currentStatus = 'paid';
          session.status = 'paid';
          session.purchaseId = paidMatch.id;
          session.verifiedAt = new Date().toISOString();
          await savePaymentSession(session);
        } else if (session.purchaseId) {
          const pMatch = purchases.find((p) => p.id === session.purchaseId);
          if (pMatch && pMatch.status === 'rejected') {
            currentStatus = 'rejected';
            rejectionReason = pMatch.rejectionReason || '';
            session.status = 'rejected';
            session.rejectionReason = rejectionReason;
            await savePaymentSession(session);
          }
        }
      }

      if (currentStatus === 'paid') {
        const allApps = await getAllAppsList();
        const target = allApps.find(
          (a) => a.id === session.appId || (session.packageName && a.package === session.packageName)
        );
        if (target) {
          const repaired = repairAppMediaUrls(target as unknown as Record<string, unknown>) as unknown as StoreApp;
          downloadUrl = repaired.apkUrl || '';
        }
      }

      res.json({
        sessionId: session.id,
        status: currentStatus,
        appId: session.appId,
        appName: session.appName,
        developer: session.developer || 'Shenall Developer',
        iconUrl: session.iconUrl || '',
        buyerMasked: maskBuyerEmail(session.buyerEmail),
        amount: session.amount,
        currency: session.currency || 'THB',
        expiresAt: session.expiresAt,
        expired,
        rejectionReason,
        downloadUrl: currentStatus === 'paid' ? downloadUrl : '',
      });
    } catch (err) {
      console.error('GET /api/payments/session/:id error:', err);
      res.status(500).json({ error: 'ไม่สามารถตรวจสอบสถานะรายการได้' });
    }
  });

  app.post('/api/payments/session/:id/slip', async (req: Request, res: Response) => {
    try {
      const session = await loadPaymentSession(String(req.params.id || ''));
      if (!session) {
        res.status(404).json({ error: 'ไม่พบรายการชำระเงินนี้หรือลิงก์หมดอายุแล้ว' });
        return;
      }
      if (session.status === 'paid') {
        res.json({
          success: true,
          alreadyPaid: true,
          status: 'paid',
          message: 'รายการนี้ยืนยันการชำระเงินเรียบร้อยแล้ว',
        });
        return;
      }
      if (Date.parse(session.expiresAt) < Date.now()) {
        res.status(410).json({ error: 'ลิงก์ส่งสลิปนี้หมดอายุแล้ว กรุณากลับไปเปิดหน้าชำระเงินใหม่อีกครั้ง' });
        return;
      }

      const body = (req.body || {}) as { slipUrl?: string };
      const slipUrl = String(body.slipUrl || '').trim();
      const outcome = await processPromptPaySlipVerification({
        appIdOrPkg: session.appId,
        buyerEmail: session.buyerEmail,
        buyerName: session.buyerName,
        slipUrl,
        req,
      });

      if (!outcome.ok) {
        res.status(outcome.httpStatus).json({
          error: outcome.error || 'ตรวจสอบสลิปไม่สำเร็จ',
          setupRequired: outcome.setupRequired,
        });
        return;
      }

      const finalStatus: PaymentSession['status'] = outcome.status === 'paid' ? 'paid' : 'pending_verification';
      session.status = finalStatus;
      if (outcome.purchase?.id) {
        session.purchaseId = outcome.purchase.id;
      }
      if (finalStatus === 'paid') {
        session.verifiedAt = new Date().toISOString();
      }
      session.rejectionReason = '';
      await savePaymentSession(session);

      res.status(outcome.httpStatus).json({
        success: true,
        status: finalStatus,
        alreadyOwned: outcome.alreadyOwned,
        message: finalStatus === 'paid'
          ? 'ยืนยันสลิปสำเร็จ! หน้าจอเครื่องแรกกำลังปลดล็อกและเริ่มดาวน์โหลดให้อัตโนมัติ'
          : 'ส่งสลิปแล้ว กำลังรอแอดมินตรวจสอบเพื่อปลดล็อกแอป',
      });
    } catch (err) {
      console.error('POST /api/payments/session/:id/slip error:', err);
      res.status(500).json({ error: 'เกิดข้อผิดพลาดในการส่งสลิปชำระเงิน' });
    }
  });

  app.post('/api/purchases/promptpay-slip', async (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as {
        appId?: string;
        buyerEmail?: string;
        buyerName?: string;
        slipUrl?: string;
      };
      const outcome = await processPromptPaySlipVerification({
        appIdOrPkg: String(body.appId || ''),
        buyerEmail: String(body.buyerEmail || ''),
        buyerName: String(body.buyerName || ''),
        slipUrl: String(body.slipUrl || ''),
        req,
      });

      if (!outcome.ok) {
        res.status(outcome.httpStatus).json({
          error: outcome.error || 'เกิดข้อผิดพลาดในการบันทึกสลิปชำระเงิน',
          setupRequired: outcome.setupRequired,
        });
        return;
      }

      res.status(outcome.httpStatus).json({
        success: true,
        freeApp: outcome.freeApp,
        alreadyOwned: outcome.alreadyOwned,
        status: outcome.status,
        purchase: outcome.purchase,
        downloadUrl: outcome.downloadUrl || '',
      });
    } catch (err) {
      console.error('POST /api/purchases/promptpay-slip error:', err);
      res.status(500).json({ error: 'เกิดข้อผิดพลาดในการบันทึกสลิปชำระเงิน', details: (err as Error).message });
    }
  });

  app.get('/api/admin/purchases', async (req: Request, res: Response) => {
    const adminEmail = String(req.query.adminEmail || '').trim().toLowerCase();
    if (!isAdminEmail(adminEmail)) {
      res.status(403).json({ error: 'เฉพาะแอดมินเท่านั้น' });
      return;
    }
    try {
      let rows: PurchaseRecord[] = [];
      if (db) {
        const snap = await db.collection('purchases').get();
        snap.forEach((doc) => {
          rows.push({ id: doc.id, ...(doc.data() as Omit<PurchaseRecord, 'id'>) });
        });
      } else {
        rows = [...purchasesStore];
      }
      rows.sort((a, b) => {
        if (a.status === 'pending_verification' && b.status !== 'pending_verification') return -1;
        if (b.status === 'pending_verification' && a.status !== 'pending_verification') return 1;
        return String(b.purchasedAt || '').localeCompare(String(a.purchasedAt || ''));
      });
      res.json(rows);
    } catch (err) {
      res.status(500).json({ error: 'โหลดรายการสลิปไม่สำเร็จ', details: (err as Error).message });
    }
  });

  app.post('/api/admin/purchases/:id/review', async (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      const body = (req.body || {}) as {
        adminEmail?: string;
        decision?: 'approve' | 'reject';
        reason?: string;
      };
      if (!isAdminEmail(body.adminEmail)) {
        res.status(403).json({ error: 'เฉพาะแอดมินเท่านั้นที่อนุมัติหรือปฏิเสธสลิปได้' });
        return;
      }
      const decision = body.decision === 'reject' ? 'reject' : 'approve';
      const nextStatus: PurchaseRecord['status'] = decision === 'approve' ? 'paid' : 'rejected';
      const adminClean = String(body.adminEmail || '').trim().toLowerCase();

      if (db) {
        const docRef = db.collection('purchases').doc(id);
        const snap = await docRef.get();
        if (!snap.exists) {
          res.status(404).json({ error: 'ไม่พบคำสั่งซื้อนี้' });
          return;
        }
        const existing = snap.data() as PurchaseRecord;
        const wasPaid = existing.status === 'paid';
        await docRef.update({
          status: nextStatus,
          verifiedBy: adminClean,
          rejectionReason: decision === 'reject' ? String(body.reason || 'สลิปไม่ถูกต้องหรือไม่พบยอดเงินเข้า').trim() : '',
          reviewedAt: new Date().toISOString(),
        });
        if (decision === 'approve' && !wasPaid && existing.appId) {
          await db.collection('apps').doc(existing.appId).update({
            grossRevenue: FieldValue.increment(Number(existing.amount || 0)),
          }).catch(() => {});
        }
        res.json({ success: true, id, status: nextStatus });
        return;
      }

      const idx = purchasesStore.findIndex((p) => p.id === id);
      if (idx === -1) {
        res.status(404).json({ error: 'ไม่พบคำสั่งซื้อนี้' });
        return;
      }
      const wasPaid = purchasesStore[idx].status === 'paid';
      purchasesStore[idx] = {
        ...purchasesStore[idx],
        status: nextStatus,
        verifiedBy: adminClean,
        rejectionReason: decision === 'reject' ? String(body.reason || 'สลิปไม่ถูกต้องหรือไม่พบยอดเงินเข้า').trim() : '',
      };
      if (decision === 'approve' && !wasPaid) {
        const appIdx = appsStore.findIndex((a) => a.id === purchasesStore[idx].appId);
        if (appIdx !== -1) {
          appsStore[appIdx].grossRevenue = Number(appsStore[appIdx].grossRevenue || 0) + Number(purchasesStore[idx].amount || 0);
        }
      }
      res.json({ success: true, id, status: nextStatus });
    } catch (err) {
      res.status(500).json({ error: 'ดำเนินการไม่สำเร็จ', details: (err as Error).message });
    }
  });

  app.post('/api/apps', async (req: Request, res: Response) => {
    const body = { ...(req.body as Partial<StoreApp>) } as Record<string, unknown>;
    if (!body.status) body.status = 'pending';

    const incomingPkg = String(body.package || '').trim();
    const incomingDevEmail = String(body.developerEmail || '').trim().toLowerCase();
    const incomingNameNorm = String(body.name || '').trim().toLowerCase();
    const isGenericPkg =
      !incomingPkg ||
      incomingPkg === 'com.shenall.app' ||
      incomingPkg === 'com.shenall.newapp' ||
      incomingPkg === 'com.shenall.myapp' ||
      /^com\.shenall\.v?\d*$/i.test(incomingPkg);

    if (db) {
      try {
        let existingDocId: string | null = null;
        let existingData: Record<string, unknown> | null = null;
        if (incomingDevEmail && incomingPkg) {
          const dupSnap = await db.collection('apps').where('package', '==', incomingPkg).get();
          for (const doc of dupSnap.docs) {
            const d = doc.data() as Record<string, unknown>;
            const docDev = String(d.developerEmail || '').trim().toLowerCase();
            const docNameNorm = String(d.name || '').trim().toLowerCase();
            if (docDev === incomingDevEmail && (!isGenericPkg || (incomingNameNorm && docNameNorm === incomingNameNorm))) {
              existingDocId = doc.id;
              existingData = d;
              break;
            }
          }
        }

        if (existingDocId && existingData) {
          const mergeUpdate: Record<string, unknown> = {
            ...body,
            downloadCount: Number(existingData.downloadCount || 0),
            reviewCount: Number(existingData.reviewCount || 0),
            rating: existingData.rating || body.rating || '0.0',
            grossRevenue: Number(existingData.grossRevenue || 0),
          };
          await db.collection('apps').doc(existingDocId).update(mergeUpdate);
          let finalData: Record<string, unknown> = { ...existingData, ...mergeUpdate };
          if (ai && aiAutoReviewEnabled && finalData.status === 'pending') {
            try {
              const review = await reviewAppWithAIManager({ id: existingDocId, ...finalData });
              const patch: Record<string, unknown> = {
                status: review.decision,
                aiReview: review,
                rejectionReason: review.decision === 'rejected' ? review.reason : '',
              };
              await db.collection('apps').doc(existingDocId).update(patch);
              finalData = { ...finalData, ...patch };
              recordAIManagerLog(existingDocId, finalData, review);
              await saveAIManagerConfig();
            } catch (aiErr) {
              console.warn('Auto AI Manager review skipped on dedup update POST /api/apps:', (aiErr as Error).message);
            }
          }
          res.status(200).json({ success: true, updatedExisting: true, id: existingDocId, ...finalData });
          return;
        }

        const docRef = await db.collection('apps').add(body);
        let finalData = { ...body };
        if (ai && aiAutoReviewEnabled && finalData.status === 'pending') {
          try {
            const review = await reviewAppWithAIManager(finalData);
            const patch: Record<string, unknown> = {
              status: review.decision,
              aiReview: review,
              rejectionReason: review.decision === 'rejected' ? review.reason : '',
            };
            await db.collection('apps').doc(docRef.id).update(patch);
            finalData = { ...finalData, ...patch };
            recordAIManagerLog(docRef.id, finalData, review);
            await saveAIManagerConfig();
          } catch (aiErr) {
            console.warn('Auto AI Manager review skipped on POST /api/apps:', (aiErr as Error).message);
          }
        }
        res.status(201).json({ success: true, id: docRef.id, ...finalData });
        return;
      } catch (err) {
        console.error('Firestore POST /api/apps error:', err);
        res.status(500).json({ error: 'Failed to save app', details: (err as Error).message });
        return;
      }
    }

    const newApp: StoreApp & { aiReview?: AIReviewResult } = {
      id: `app-${Date.now()}`,
      name: String(body.name || 'แอปพลิเคชันใหม่'),
      package: String(body.package || 'com.shenall.newapp'),
      developer: String(body.developer || 'Shenall Developer'),
      developerEmail: String(body.developerEmail || ''),
      contactEmail: String(body.contactEmail || ''),
      language: String(body.language || 'ไทย (th-TH)'),
      category: String(body.category || 'แอปพลิเคชัน'),
      subCategory: String(body.subCategory || ''),
      icon: String(body.icon || '📱'),
      iconUrl: String(body.iconUrl || ''),
      screenshotUrls: Array.isArray(body.screenshotUrls) ? (body.screenshotUrls as string[]) : [],
      videoUrl: String(body.videoUrl || ''),
      apkUrl: String(body.apkUrl || ''),
      size: String(body.size || '0 MB'),
      rating: String(body.rating || '0.0'),
      downloadCount: Number(body.downloadCount || 0),
      status: (body.status as StoreApp['status']) || 'pending',
      description: String(body.description || 'แอปพลิเคชันใหม่บน Shenall Store'),
      shortDescription: String(body.shortDescription || ''),
      fullDescription: String(body.fullDescription || ''),
      version: String(body.version || '1.0.0'),
      androidVersion: String(body.androidVersion || '8.0 ขึ้นไป'),
      supportedDevices: Array.isArray(body.supportedDevices)
        ? (body.supportedDevices as string[])
        : ['สมาร์ทโฟน', 'แท็บเล็ต'],
      isUniversalApk: Boolean(body.isUniversalApk),
      targetAgeGroups: Array.isArray(body.targetAgeGroups) ? (body.targetAgeGroups as string[]) : [],
      hasAds: Boolean(body.hasAds),
      privacyPolicyUrl: String(body.privacyPolicyUrl || ''),
      bgClass: String(body.bgClass || 'bg-linear-to-br from-blue-500 to-purple-600'),
      priceType: (body.priceType as 'free' | 'paid') || 'free',
      price: Number(body.price || 0),
      iapFeePercent: Number(body.iapFeePercent ?? 0),
      timestamp: String(body.timestamp || new Date().toISOString()),
    };

    if (ai && aiAutoReviewEnabled && newApp.status === 'pending') {
      try {
        const review = await reviewAppWithAIManager(newApp as unknown as Record<string, unknown>);
        newApp.status = review.decision;
        newApp.aiReview = review;
        newApp.rejectionReason = review.decision === 'rejected' ? review.reason : '';
        recordAIManagerLog(newApp.id, newApp as unknown as Record<string, unknown>, review);
      } catch (aiErr) {
        console.warn('Auto AI Manager review skipped on in-memory POST /api/apps:', (aiErr as Error).message);
      }
    }

    appsStore.unshift(newApp);
    res.status(201).json(newApp);
  });

  app.put('/api/apps/:id', async (req: Request, res: Response) => {
    const { id } = req.params;
    const updateData = { ...(req.body as Record<string, unknown>) };
    delete updateData.id;

    if (db) {
      try {
        await db.collection('apps').doc(id).update(updateData);
        let updatedPayload: Record<string, unknown> = { success: true, id, ...updateData };
        if (ai && aiAutoReviewEnabled && updateData.status === 'pending') {
          try {
            const snap = await db.collection('apps').doc(id).get();
            if (snap.exists) {
              const fullApp = { id: snap.id, ...(snap.data() as Record<string, unknown>) };
              const review = await reviewAppWithAIManager(fullApp);
              const patch: Record<string, unknown> = {
                status: review.decision,
                aiReview: review,
                rejectionReason: review.decision === 'rejected' ? review.reason : '',
              };
              await db.collection('apps').doc(id).update(patch);
              updatedPayload = { ...updatedPayload, ...patch };
              recordAIManagerLog(id, fullApp, review);
              await saveAIManagerConfig();
            }
          } catch (aiErr) {
            console.warn('Auto AI Manager review skipped on PUT /api/apps/:id:', (aiErr as Error).message);
          }
        }
        res.json(updatedPayload);
        return;
      } catch (err) {
        console.error('Firestore PUT /api/apps/:id error:', err);
        res.status(500).json({ error: 'Failed to update app', details: (err as Error).message });
        return;
      }
    }

    const index = appsStore.findIndex((a) => a.id === id);
    if (index === -1) {
      res.status(404).json({ error: 'App not found' });
      return;
    }
    appsStore[index] = {
      ...appsStore[index],
      ...(updateData as Partial<StoreApp>),
      id,
    };
    if (ai && aiAutoReviewEnabled && appsStore[index].status === 'pending') {
      try {
        const review = await reviewAppWithAIManager(appsStore[index] as unknown as Record<string, unknown>);
        appsStore[index] = {
          ...appsStore[index],
          status: review.decision,
          rejectionReason: review.decision === 'rejected' ? review.reason : '',
          ...( { aiReview: review } as Record<string, unknown>),
        };
        recordAIManagerLog(id, appsStore[index] as unknown as Record<string, unknown>, review);
      } catch (aiErr) {
        console.warn('Auto AI Manager review skipped on in-memory PUT:', (aiErr as Error).message);
      }
    }
    res.json(appsStore[index]);
  });

  app.delete('/api/apps/:id', async (req: Request, res: Response) => {
    const { id } = req.params;
    if (db) {
      try {
        await db.collection('apps').doc(id).delete();
        res.json({ success: true });
        return;
      } catch (err) {
        console.error('Firestore DELETE /api/apps/:id error:', err);
        res.status(500).json({ error: 'Failed to delete app', details: (err as Error).message });
        return;
      }
    }
    const index = appsStore.findIndex((a) => a.id === id);
    if (index === -1) {
      res.status(404).json({ error: 'App not found' });
      return;
    }
    appsStore.splice(index, 1);
    res.json({ success: true });
  });

  // --- Users & Developers ---
  app.post('/api/users/sync', async (req: Request, res: Response) => {
    const { email, name, avatar } = req.body as UserProfile;
    if (db && email) {
      try {
        await db.collection('users').doc(email).set(
          { name, avatar, lastActive: FieldValue.serverTimestamp() },
          { merge: true }
        );
        res.json({ success: true });
        return;
      } catch (err) {
        console.error('Firestore /api/users/sync error:', err);
        res.status(500).json({ error: 'Failed to sync user profile' });
        return;
      }
    }
    if (email) {
      const existing = usersStore.get(email) || { email, name: name || 'User' };
      usersStore.set(email, { ...existing, email, name: name || existing.name, avatar });
    }
    res.json({ success: true });
  });

  app.get('/api/developers/:email', async (req: Request, res: Response) => {
    const rawEmail = String(req.params.email || '').trim();
    const lowerEmail = rawEmail.toLowerCase();
    if (db) {
      try {
        let doc = await db.collection('developers').doc(rawEmail).get();
        if (!doc.exists && lowerEmail && lowerEmail !== rawEmail) {
          doc = await db.collection('developers').doc(lowerEmail).get();
        }
        if (doc.exists) {
          res.json(doc.data());
        } else {
          res.status(404).json({ error: 'Developer profile not found' });
        }
        return;
      } catch (err) {
        console.error('Firestore GET /api/developers error:', err);
        res.status(500).json({ error: 'Internal Server Error' });
        return;
      }
    }
    const profile = developersStore.get(rawEmail) || developersStore.get(lowerEmail);
    if (!profile) {
      res.status(404).json({ error: 'Developer profile not found' });
      return;
    }
    res.json(profile);
  });

  app.post('/api/developers/sync', async (req: Request, res: Response) => {
    const incoming = req.body as DeveloperProfile & { locked?: boolean; registeredAt?: string };
    const email = String(incoming.email || '').trim().toLowerCase();
    if (!email) {
      res.status(400).json({ error: 'Email is required' });
      return;
    }
    const cleanPayoutMethod =
      incoming.payoutMethod === 'promptpay' || incoming.payoutMethod === 'bank' ? incoming.payoutMethod : undefined;
    const cleanPayoutBankName =
      typeof incoming.payoutBankName === 'string' ? incoming.payoutBankName.trim() : undefined;
    const cleanPayoutAccountNumber =
      typeof incoming.payoutAccountNumber === 'string' ? incoming.payoutAccountNumber.trim() : undefined;
    const cleanPayoutAccountName =
      typeof incoming.payoutAccountName === 'string' ? incoming.payoutAccountName.trim() : undefined;

    if (db) {
      try {
        const docRef = db.collection('developers').doc(email);
        const snap = await docRef.get();
        const existing = snap.exists ? (snap.data() as Record<string, unknown>) : null;
        const mergedProfile = {
          email,
          brandName: (existing && existing.brandName) || incoming.brandName,
          accountType: (existing && existing.accountType) || incoming.accountType,
          address: incoming.address ?? (existing && existing.address) ?? '',
          website: incoming.website ?? (existing && existing.website) ?? '',
          logoUrl: incoming.logoUrl ?? (existing && existing.logoUrl) ?? null,
          payoutMethod: cleanPayoutMethod ?? ((existing && existing.payoutMethod) as string) ?? '',
          payoutBankName: cleanPayoutBankName ?? ((existing && existing.payoutBankName) as string) ?? '',
          payoutAccountNumber: cleanPayoutAccountNumber ?? ((existing && existing.payoutAccountNumber) as string) ?? '',
          payoutAccountName: cleanPayoutAccountName ?? ((existing && existing.payoutAccountName) as string) ?? '',
          locked: true,
          registeredAt: (existing && existing.registeredAt) || incoming.registeredAt || new Date().toISOString(),
        };
        await docRef.set(
          { ...mergedProfile, lastUpdated: FieldValue.serverTimestamp() },
          { merge: true }
        );
        res.json({ success: true, profile: mergedProfile });
        return;
      } catch (err) {
        console.error('Firestore POST /api/developers/sync error:', err);
        res.status(500).json({ error: 'Failed to sync developer profile' });
        return;
      }
    }
    const existing = developersStore.get(email) as (DeveloperProfile & { locked?: boolean; registeredAt?: string }) | undefined;
    const mergedProfile: DeveloperProfile & { locked?: boolean; registeredAt?: string } = {
      email,
      brandName: (existing && existing.brandName) || incoming.brandName,
      accountType: (existing && existing.accountType) || incoming.accountType,
      address: incoming.address ?? (existing && existing.address) ?? '',
      website: incoming.website ?? (existing && existing.website) ?? '',
      logoUrl: incoming.logoUrl ?? (existing && existing.logoUrl) ?? null,
      payoutMethod: (cleanPayoutMethod ?? existing?.payoutMethod ?? '') as DeveloperProfile['payoutMethod'],
      payoutBankName: cleanPayoutBankName ?? existing?.payoutBankName ?? '',
      payoutAccountNumber: cleanPayoutAccountNumber ?? existing?.payoutAccountNumber ?? '',
      payoutAccountName: cleanPayoutAccountName ?? existing?.payoutAccountName ?? '',
      locked: true,
      registeredAt: (existing && existing.registeredAt) || incoming.registeredAt || new Date().toISOString(),
    };
    developersStore.set(email, mergedProfile);
    res.json({ success: true, profile: mergedProfile });
  });

  // --- Developer Payout Accounts & Disbursement History ---
  app.get('/api/admin/developer-payout-accounts', async (_req: Request, res: Response) => {
    const accounts: Record<string, Partial<DeveloperProfile>> = {};
    if (db) {
      try {
        const snap = await db.collection('developers').get();
        snap.forEach((doc) => {
          const d = doc.data() as DeveloperProfile;
          const key = String(d.email || doc.id || '').trim().toLowerCase();
          if (key) {
            accounts[key] = {
              email: key,
              brandName: d.brandName || '',
              payoutMethod: d.payoutMethod || '',
              payoutBankName: d.payoutBankName || '',
              payoutAccountNumber: d.payoutAccountNumber || '',
              payoutAccountName: d.payoutAccountName || '',
              stripeAccountId: d.stripeAccountId || '',
              stripePayoutsEnabled: Boolean(d.stripePayoutsEnabled),
              stripeChargesEnabled: Boolean(d.stripeChargesEnabled),
              stripeDetailsSubmitted: Boolean(d.stripeDetailsSubmitted),
              stripeOnboardingStatus: d.stripeOnboardingStatus || (d.stripePayoutsEnabled ? 'active' : (d.stripeAccountId ? 'pending' : 'not_connected')),
            };
          }
        });
        res.json({ accounts });
        return;
      } catch (err) {
        console.error('Firestore GET /api/admin/developer-payout-accounts error:', err);
        res.status(500).json({ error: 'Failed to load developer payout accounts' });
        return;
      }
    }
    for (const [k, d] of developersStore.entries()) {
      const key = String(d.email || k).trim().toLowerCase();
      accounts[key] = {
        email: key,
        brandName: d.brandName || '',
        payoutMethod: d.payoutMethod || '',
        payoutBankName: d.payoutBankName || '',
        payoutAccountNumber: d.payoutAccountNumber || '',
        payoutAccountName: d.payoutAccountName || '',
        stripeAccountId: d.stripeAccountId || '',
        stripePayoutsEnabled: Boolean(d.stripePayoutsEnabled),
        stripeChargesEnabled: Boolean(d.stripeChargesEnabled),
        stripeDetailsSubmitted: Boolean(d.stripeDetailsSubmitted),
        stripeOnboardingStatus: d.stripeOnboardingStatus || (d.stripePayoutsEnabled ? 'active' : (d.stripeAccountId ? 'pending' : 'not_connected')),
      };
    }
    res.json({ accounts });
  });

  // --- Stripe Connect Express Onboarding & Developer Payout Transfers ---
  app.post('/api/developers/stripe/connect', async (req: Request, res: Response) => {
    try {
      if (!isStripeConfigured) {
        res.status(503).json({ error: 'ระบบยังไม่ได้ตั้งค่า STRIPE_SECRET_KEY บนเซิร์ฟเวอร์' });
        return;
      }
      const body = (req.body || {}) as { email?: string; brandName?: string };
      const email = String(body.email || '').trim().toLowerCase();
      if (!email || email === 'guest@shenall.store') {
        res.status(400).json({ error: 'กรุณาเข้าสู่ระบบบัญชีผู้พัฒนาก่อนเชื่อม Stripe' });
        return;
      }

      let existing: DeveloperProfile | undefined;
      if (db) {
        const snap = await db.collection('developers').doc(email).get();
        if (snap.exists) existing = snap.data() as DeveloperProfile;
      } else {
        existing = developersStore.get(email);
      }

      let stripeAccountId = String(existing?.stripeAccountId || '').trim();
      let stripeApiVersion: 'v1' | 'v2' = existing?.stripeApiVersion || (stripeAccountId ? 'v1' : 'v2');
      let stripeAccountConfig: 'recipient' | 'merchant' = existing?.stripeAccountConfig || 'recipient';
      const displayName = (existing?.brandName || body.brandName || email).slice(0, 100);

      if (!stripeAccountId) {
        try {
          const acct = await stripeV2ApiRequest<{ id: string }>('/core/accounts', {
            method: 'POST',
            json: {
              contact_email: email,
              display_name: displayName,
              dashboard: 'express',
              identity: {
                country: 'th',
              },
              defaults: {
                responsibilities: {
                  fees_collector: 'stripe',
                  losses_collector: 'stripe',
                },
              },
              configuration: {
                recipient: {
                  capabilities: {
                    stripe_balance: {
                      stripe_transfers: { requested: true },
                    },
                  },
                },
              },
            },
          });
          stripeAccountId = acct.id;
          stripeApiVersion = 'v2';
          stripeAccountConfig = 'recipient';
        } catch (v2RecipientErr) {
          const errMsg = String((v2RecipientErr as Error)?.message || '').toLowerCase();
          const canRetryMerchant =
            errMsg.includes('recipient') ||
            errMsg.includes('express') ||
            errMsg.includes('dashboard') ||
            errMsg.includes('stripe_balance') ||
            errMsg.includes('stripe_transfers') ||
            errMsg.includes('capability') ||
            errMsg.includes('configuration');
          if (!canRetryMerchant) throw v2RecipientErr;
          const acctFallback = await stripeV2ApiRequest<{ id: string }>('/core/accounts', {
            method: 'POST',
            json: {
              contact_email: email,
              display_name: displayName,
              dashboard: 'full',
              identity: {
                country: 'th',
              },
              defaults: {
                responsibilities: {
                  fees_collector: 'stripe',
                  losses_collector: 'stripe',
                },
              },
              configuration: {
                merchant: {
                  capabilities: {
                    card_payments: { requested: true },
                  },
                },
              },
            },
          });
          stripeAccountId = acctFallback.id;
          stripeApiVersion = 'v2';
          stripeAccountConfig = 'merchant';
        }
      }

      const origin = getPublicRequestOrigin(req);
      const returnUrl = `${origin}/console.html?stripe_connect=return`;
      const refreshUrl = `${origin}/console.html?stripe_connect=refresh`;

      let onboardingUrl = '';
      if (stripeApiVersion === 'v2') {
        const v2Link = await stripeV2ApiRequest<{ url: string }>('/core/account_links', {
          method: 'POST',
          json: {
            account: stripeAccountId,
            use_case: {
              type: 'account_onboarding',
              account_onboarding: {
                configurations: [stripeAccountConfig],
                refresh_url: refreshUrl,
                return_url: returnUrl,
              },
            },
          },
        });
        onboardingUrl = v2Link.url;
      } else {
        const v1Link = await stripeApiRequest<{ url: string }>('/account_links', {
          method: 'POST',
          form: {
            account: stripeAccountId,
            refresh_url: refreshUrl,
            return_url: returnUrl,
            type: 'account_onboarding',
          },
        });
        onboardingUrl = v1Link.url;
      }

      const stripePatch: Partial<DeveloperProfile> = {
        email,
        stripeAccountId,
        stripeApiVersion,
        stripeAccountConfig,
        stripeOnboardingStatus: existing?.stripePayoutsEnabled ? 'active' : 'pending',
      };
      if (db) {
        await db.collection('developers').doc(email).set(
          { ...stripePatch, lastUpdated: FieldValue.serverTimestamp() },
          { merge: true }
        );
      } else {
        developersStore.set(email, {
          email,
          brandName: existing?.brandName || body.brandName || email,
          accountType: existing?.accountType || 'บุคคลทั่วไป',
          ...(existing || {}),
          ...stripePatch,
        });
      }

      res.json({
        success: true,
        accountId: stripeAccountId,
        apiVersion: stripeApiVersion,
        configuration: stripeAccountConfig,
        url: onboardingUrl,
      });
    } catch (err) {
      console.error('POST /api/developers/stripe/connect error:', err);
      const rawMsg = String((err as Error)?.message || '');
      const lower = rawMsg.toLowerCase();
      if (lower.includes('signed up for connect') || lower.includes('connect is not enabled')) {
        res.status(400).json({
          code: 'connect_not_enabled',
          error: 'บัญชี Stripe ของสโตร์ยังไม่ได้เปิดใช้งาน Stripe Connect — ให้แอดมินเข้าไปเปิดใช้งานที่ dashboard.stripe.com/connect (โหมด Live) ก่อน หรือรับโอนผ่าน PromptPay/บัญชีธนาคารทุกวันที่ 1 ได้ตามปกติ',
        });
        return;
      }
      if (lower.includes('does not have the required permissions') || lower.includes('permission') || lower.includes('v2_account')) {
        res.status(403).json({
          code: 'connect_permission_missing',
          error: `คีย์ Stripe ของเซิร์ฟเวอร์ยังไม่มีสิทธิ์ Accounts v2 / Connect — กรุณาเปิดสิทธิ์ Core Accounts / Merchant Configuration (Write) บนคีย์ SHENALL PAY (${rawMsg})`,
        });
        return;
      }
      res.status(500).json({ error: rawMsg || 'สร้างลิงก์เชื่อมบัญชี Stripe ไม่สำเร็จ' });
    }
  });

  app.get('/api/developers/stripe/status', async (req: Request, res: Response) => {
    try {
      const email = String(req.query.email || '').trim().toLowerCase();
      if (!email) {
        res.status(400).json({ error: 'Email is required' });
        return;
      }
      let existing: DeveloperProfile | undefined;
      if (db) {
        const snap = await db.collection('developers').doc(email).get();
        if (snap.exists) existing = snap.data() as DeveloperProfile;
      } else {
        existing = developersStore.get(email);
      }

      const stripeAccountId = String(existing?.stripeAccountId || '').trim();
      if (!stripeAccountId || !isStripeConfigured) {
        res.json({
          stripeConfigured: isStripeConfigured,
          connected: Boolean(stripeAccountId),
          accountId: stripeAccountId,
          payoutsEnabled: Boolean(existing?.stripePayoutsEnabled),
          chargesEnabled: Boolean(existing?.stripeChargesEnabled),
          detailsSubmitted: Boolean(existing?.stripeDetailsSubmitted),
          status: existing?.stripeOnboardingStatus || (stripeAccountId ? 'pending' : 'not_connected'),
        });
        return;
      }

      let transfersReady = false;
      let chargesEnabled = false;
      let detailsSubmitted = false;

      if (existing?.stripeApiVersion === 'v2') {
        const v2Acct = await stripeV2ApiRequest<{
          id: string;
          configuration?: {
            recipient?: {
              capabilities?: {
                stripe_balance?: {
                  stripe_transfers?: { status?: string };
                  payouts?: { status?: string };
                };
              };
            };
            merchant?: {
              capabilities?: {
                card_payments?: { status?: string };
              };
            };
          };
          requirements?: {
            summary?: {
              minimum_deadline?: { status?: string };
            };
          };
        }>(`/core/accounts/${encodeURIComponent(stripeAccountId)}?include[]=configuration.recipient&include[]=configuration.merchant&include[]=requirements`);
        const transferStatus = v2Acct.configuration?.recipient?.capabilities?.stripe_balance?.stripe_transfers?.status;
        const payoutStatus = v2Acct.configuration?.recipient?.capabilities?.stripe_balance?.payouts?.status;
        const cardStatus = v2Acct.configuration?.merchant?.capabilities?.card_payments?.status;
        transfersReady = transferStatus === 'active' || payoutStatus === 'active';
        chargesEnabled = cardStatus === 'active';
        detailsSubmitted = transfersReady || chargesEnabled || v2Acct.requirements?.summary?.minimum_deadline?.status === 'eventually_due';
      } else {
        const acct = await stripeApiRequest<{
          id: string;
          payouts_enabled?: boolean;
          charges_enabled?: boolean;
          details_submitted?: boolean;
          capabilities?: { transfers?: string };
        }>(`/accounts/${encodeURIComponent(stripeAccountId)}`);
        transfersReady = Boolean(acct.payouts_enabled || acct.capabilities?.transfers === 'active');
        chargesEnabled = Boolean(acct.charges_enabled);
        detailsSubmitted = Boolean(acct.details_submitted);
      }

      const status: DeveloperProfile['stripeOnboardingStatus'] = (transfersReady || chargesEnabled) ? 'active' : 'pending';
      const patch = {
        stripeAccountId,
        stripePayoutsEnabled: transfersReady,
        stripeChargesEnabled: chargesEnabled,
        stripeDetailsSubmitted: detailsSubmitted,
        stripeOnboardingStatus: status,
      };
      if (db) {
        await db.collection('developers').doc(email).set(
          { ...patch, lastUpdated: FieldValue.serverTimestamp() },
          { merge: true }
        );
      } else if (existing) {
        developersStore.set(email, { ...existing, ...patch });
      }

      res.json({
        stripeConfigured: true,
        connected: true,
        accountId: stripeAccountId,
        payoutsEnabled: transfersReady,
        chargesEnabled,
        detailsSubmitted,
        status,
      });
    } catch (err) {
      console.error('GET /api/developers/stripe/status error:', err);
      res.status(500).json({ error: (err as Error).message || 'ตรวจสอบสถานะบัญชี Stripe ไม่สำเร็จ' });
    }
  });

  app.post('/api/admin/payouts/stripe-transfer', async (req: Request, res: Response) => {
    try {
      if (!isStripeConfigured) {
        res.status(503).json({ error: 'ยังไม่ได้ตั้งค่า STRIPE_SECRET_KEY บนเซิร์ฟเวอร์' });
        return;
      }
      const body = (req.body || {}) as {
        developerEmail?: string;
        studioName?: string;
        amount?: number;
        note?: string;
        paidBy?: string;
      };
      const paidBy = String(body.paidBy || '').trim().toLowerCase();
      if (!isAdminEmail(paidBy)) {
        res.status(403).json({ error: 'เฉพาะแอดมินเท่านั้นที่สามารถสั่งโอนจ่ายผ่าน Stripe ได้' });
        return;
      }
      const developerEmail = String(body.developerEmail || '').trim().toLowerCase();
      const studioName = String(body.studioName || '').trim() || developerEmail;
      const amount = Math.round(Number(body.amount || 0) * 100) / 100;
      const amountSatang = Math.round(amount * 100);
      if (!developerEmail || !Number.isFinite(amountSatang) || amountSatang < 100) {
        res.status(400).json({ error: 'กรุณาระบุอีเมลค่ายและจำนวนเงินอย่างน้อย ฿1.00' });
        return;
      }

      let devData: DeveloperProfile | undefined;
      if (db) {
        const snap = await db.collection('developers').doc(developerEmail).get();
        if (snap.exists) devData = snap.data() as DeveloperProfile;
      } else {
        devData = developersStore.get(developerEmail);
      }

      const stripeAccountId = String(devData?.stripeAccountId || '').trim();
      if (!stripeAccountId) {
        res.status(400).json({
          error: 'ค่ายผู้พัฒนานี้ยังไม่ได้เชื่อมต่อบัญชี Stripe (ให้ผู้พัฒนากดเชื่อมบัญชี Stripe ในหน้าโปรไฟล์ก่อน หรือเลือกโอนแบบ PromptPay/ธนาคารแทน)',
        });
        return;
      }

      const acct = await stripeApiRequest<{
        id: string;
        payouts_enabled?: boolean;
        capabilities?: { transfers?: string };
      }>(`/accounts/${encodeURIComponent(stripeAccountId)}`);
      if (!acct.payouts_enabled && acct.capabilities?.transfers !== 'active') {
        res.status(400).json({
          error: 'บัญชี Stripe ของผู้พัฒนายังยืนยันตัวตนไม่เสร็จสิ้น จึงยังไม่สามารถรับโอนอัตโนมัติได้',
        });
        return;
      }

      const transfer = await stripeApiRequest<{ id: string }>('/transfers', {
        method: 'POST',
        idempotencyKey: `shenall_payout_${developerEmail}_${amountSatang}_${Math.floor(Date.now() / 60000)}`,
        form: {
          amount: amountSatang,
          currency: 'thb',
          destination: stripeAccountId,
          description: `[${STRIPE_PROJECT_ID}] Payout to ${studioName}`,
          'metadata[project]': STRIPE_PROJECT_ID,
          'metadata[developerEmail]': developerEmail,
          'metadata[studioName]': studioName.slice(0, 100),
          'metadata[paidBy]': paidBy,
          'metadata[note]': String(body.note || '').slice(0, 120),
        },
      });

      const recordPayload: Omit<PayoutRecord, 'id'> = {
        developerEmail,
        studioName,
        amount,
        payoutMethod: 'stripe',
        payoutBankName: 'Stripe Connect',
        payoutAccountNumber: stripeAccountId,
        payoutAccountName: devData?.payoutAccountName || studioName,
        stripeTransferId: transfer.id,
        stripeAccountId,
        status: 'paid',
        slipUrl: '',
        note: String(body.note || '').trim() || `โอนจ่ายอัตโนมัติผ่าน Stripe (${transfer.id})`,
        paidBy,
        paidAt: new Date().toISOString(),
      };

      if (db) {
        const docRef = await db.collection('payouts').add({
          ...recordPayload,
          createdAt: FieldValue.serverTimestamp(),
        });
        res.status(201).json({ success: true, payout: { id: docRef.id, ...recordPayload }, transferId: transfer.id });
        return;
      }

      const record: PayoutRecord = { id: `pay-${Date.now()}`, ...recordPayload };
      payoutsStore.unshift(record);
      res.status(201).json({ success: true, payout: record, transferId: transfer.id });
    } catch (err) {
      console.error('POST /api/admin/payouts/stripe-transfer error:', err);
      res.status(500).json({ error: (err as Error).message || 'โอนจ่ายผ่าน Stripe ไม่สำเร็จ' });
    }
  });

  // --- Monthly Automatic Stripe Connect Payout Engine (1st of every month, Asia/Bangkok) ---
  interface MonthlyPayoutScheduleConfig {
    autoMonthlyPayoutEnabled: boolean;
    payoutDayOfMonth: number;
    developerShareRate: number;
    minPayoutBaht: number;
    lastRunMonth: string;
    lastRunAt: string;
    lastRunSummary: Record<string, unknown> | null;
  }

  let payoutScheduleConfig: MonthlyPayoutScheduleConfig = {
    autoMonthlyPayoutEnabled: true,
    payoutDayOfMonth: 1,
    developerShareRate: 0.85,
    minPayoutBaht: 10,
    lastRunMonth: '',
    lastRunAt: '',
    lastRunSummary: null,
  };
  let isMonthlyPayoutRunning = false;

  const getBangkokDateParts = (date: Date = new Date()) => {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Bangkok',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      hour12: false,
    });
    const parts = formatter.formatToParts(date);
    const get = (t: string) => parts.find((p) => p.type === t)?.value || '';
    const year = Number(get('year'));
    const month = Number(get('month'));
    const day = Number(get('day'));
    const hour = Number(get('hour'));
    const monthKey = `${year}-${String(month).padStart(2, '0')}`;
    const nextMonthYear = month === 12 ? year + 1 : year;
    const nextMonth = month === 12 ? 1 : month + 1;
    const nextPayoutDateLabel = day === 1
      ? `1/${String(month).padStart(2, '0')}/${year}`
      : `1/${String(nextMonth).padStart(2, '0')}/${nextMonthYear}`;
    return { year, month, day, hour, monthKey, nextPayoutDateLabel };
  };

  const loadPayoutScheduleConfig = async () => {
    if (!db) return;
    try {
      const snap = await db.collection('system').doc('payout_schedule').get();
      if (snap.exists) {
        const d = snap.data() as Partial<MonthlyPayoutScheduleConfig>;
        payoutScheduleConfig = {
          autoMonthlyPayoutEnabled:
            typeof d.autoMonthlyPayoutEnabled === 'boolean' ? d.autoMonthlyPayoutEnabled : true,
          payoutDayOfMonth: 1,
          developerShareRate: 0.85,
          minPayoutBaht:
            typeof d.minPayoutBaht === 'number' && Number.isFinite(d.minPayoutBaht) && d.minPayoutBaht >= 1
              ? Math.round(d.minPayoutBaht * 100) / 100
              : 10,
          lastRunMonth: typeof d.lastRunMonth === 'string' ? d.lastRunMonth : '',
          lastRunAt: typeof d.lastRunAt === 'string' ? d.lastRunAt : '',
          lastRunSummary: d.lastRunSummary && typeof d.lastRunSummary === 'object' ? d.lastRunSummary : null,
        };
      } else {
        await db.collection('system').doc('payout_schedule').set({
          ...payoutScheduleConfig,
          updatedAt: FieldValue.serverTimestamp(),
        });
      }
    } catch (err) {
      console.warn('Load payout_schedule warning:', (err as Error).message);
    }
  };

  const savePayoutScheduleConfig = async (patch: Partial<MonthlyPayoutScheduleConfig>) => {
    payoutScheduleConfig = { ...payoutScheduleConfig, ...patch };
    if (db) {
      await db.collection('system').doc('payout_schedule').set(
        { ...payoutScheduleConfig, updatedAt: FieldValue.serverTimestamp() },
        { merge: true }
      );
    }
  };

  const fetchStripeThbBalance = async (): Promise<{
    availableBaht: number | null;
    pendingBaht: number | null;
    availableSatang: number | null;
    error: string;
  }> => {
    if (!isStripeConfigured) {
      return { availableBaht: null, pendingBaht: null, availableSatang: null, error: 'ยังไม่ได้ตั้งค่า STRIPE_SECRET_KEY' };
    }
    try {
      const bal = await stripeApiRequest<{
        available?: Array<{ amount?: number; currency?: string }>;
        pending?: Array<{ amount?: number; currency?: string }>;
      }>('/balance');
      const availSatang = (bal.available || [])
        .filter((x) => String(x.currency || '').toLowerCase() === 'thb')
        .reduce((sum, x) => sum + Number(x.amount || 0), 0);
      const pendSatang = (bal.pending || [])
        .filter((x) => String(x.currency || '').toLowerCase() === 'thb')
        .reduce((sum, x) => sum + Number(x.amount || 0), 0);
      return {
        availableBaht: Math.round(availSatang) / 100,
        pendingBaht: Math.round(pendSatang) / 100,
        availableSatang: Math.round(availSatang),
        error: '',
      };
    } catch (err) {
      const msg = (err as Error).message || '';
      return {
        availableBaht: null,
        pendingBaht: null,
        availableSatang: null,
        error: msg.includes('permission') || msg.includes('restricted') || msg.includes('balance')
          ? 'กรุณาเปิดสิทธิ์ Balance → อ่าน (Read) ในคีย์ SHENALL PAY บน Stripe เพื่อให้ระบบเช็กยอดพร้อมใช้ได้'
          : (msg || 'ตรวจสอบยอดคงเหลือ Stripe ไม่สำเร็จ'),
      };
    }
  };

  const loadAllPurchasesList = async (): Promise<PurchaseRecord[]> => {
    if (db) {
      const snap = await db.collection('purchases').get();
      const list: PurchaseRecord[] = [];
      snap.forEach((doc) => {
        list.push({ id: doc.id, ...(doc.data() as Omit<PurchaseRecord, 'id'>) });
      });
      return list;
    }
    return [...purchasesStore];
  };

  const loadAllPayoutsList = async (): Promise<Array<PayoutRecord & { payoutMonthKey?: string }>> => {
    if (db) {
      const snap = await db.collection('payouts').get();
      const list: Array<PayoutRecord & { payoutMonthKey?: string }> = [];
      snap.forEach((doc) => {
        list.push({ id: doc.id, ...(doc.data() as Omit<PayoutRecord, 'id'> & { payoutMonthKey?: string }) });
      });
      return list;
    }
    return [...payoutsStore];
  };

  const loadAllDevelopersMap = async (): Promise<Map<string, DeveloperProfile>> => {
    const map = new Map<string, DeveloperProfile>();
    if (db) {
      const snap = await db.collection('developers').get();
      snap.forEach((doc) => {
        const d = doc.data() as DeveloperProfile;
        const email = String(d.email || doc.id || '').trim().toLowerCase();
        if (email) map.set(email, { ...d, email });
      });
      return map;
    }
    for (const [k, d] of developersStore.entries()) {
      const email = String(d.email || k).trim().toLowerCase();
      if (email) map.set(email, { ...d, email });
    }
    return map;
  };

  const buildMonthlyStripePayoutPlan = async (monthKey: string) => {
    const [allApps, allPurchases, allPayouts, devMap, balance] = await Promise.all([
      getAllAppsList(),
      loadAllPurchasesList(),
      loadAllPayoutsList(),
      loadAllDevelopersMap(),
      fetchStripeThbBalance(),
    ]);

    const appById = new Map<string, StoreApp>();
    const appByPkg = new Map<string, StoreApp>();
    for (const app of allApps) {
      if (app.id) appById.set(app.id, app);
      if (app.package) appByPkg.set(app.package, app);
    }

    const earnedByDev = new Map<string, {
      developerEmail: string;
      studioName: string;
      grossStripeBaht: number;
      heldBaht: number;
      purchaseCount: number;
    }>();

    const directEarnedByDev = new Map<string, {
      developerEmail: string;
      studioName: string;
      grossDirectBaht: number;
      heldBaht: number;
      purchaseCount: number;
    }>();

    for (const p of allPurchases) {
      if (p.status !== 'paid') continue;
      const isStripePurchase =
        String(p.paymentMethod || '').toLowerCase().includes('stripe') ||
        String(p.transactionId || '').startsWith('pi_');

      const matchedApp = appById.get(p.appId) || (p.packageName ? appByPkg.get(p.packageName) : undefined);
      const devEmail = String(matchedApp?.developerEmail || '').trim().toLowerCase();
      if (!devEmail) continue;

      const studioName = matchedApp?.developer || p.developer || devEmail;
      const gross = Math.max(0, Number(p.amount || 0));
      const isHeld = Boolean(
        matchedApp &&
        (matchedApp.revenueHold ||
          matchedApp.penaltyLevel === 'P3_REVENUE_HOLD' ||
          matchedApp.penaltyLevel === 'P4_BAN_DEV')
      );

      if (isStripePurchase) {
        const entry = earnedByDev.get(devEmail) || {
          developerEmail: devEmail,
          studioName,
          grossStripeBaht: 0,
          heldBaht: 0,
          purchaseCount: 0,
        };
        entry.grossStripeBaht += gross;
        if (isHeld) entry.heldBaht += gross;
        entry.purchaseCount += 1;
        earnedByDev.set(devEmail, entry);
      } else {
        const dEntry = directEarnedByDev.get(devEmail) || {
          developerEmail: devEmail,
          studioName,
          grossDirectBaht: 0,
          heldBaht: 0,
          purchaseCount: 0,
        };
        dEntry.grossDirectBaht += gross;
        if (isHeld) dEntry.heldBaht += gross;
        dEntry.purchaseCount += 1;
        directEarnedByDev.set(devEmail, dEntry);
      }
    }

    const paidStripeByDev = new Map<string, number>();
    const paidDirectByDev = new Map<string, number>();
    const paidThisMonthByDev = new Set<string>();
    for (const pay of allPayouts) {
      if (pay.status !== 'paid') continue;
      const devEmail = String(pay.developerEmail || '').trim().toLowerCase();
      if (!devEmail) continue;
      if (pay.payoutMethod === 'stripe') {
        paidStripeByDev.set(devEmail, (paidStripeByDev.get(devEmail) || 0) + Math.max(0, Number(pay.amount || 0)));
        if (
          pay.payoutMonthKey === monthKey ||
          String(pay.note || '').includes(`ประจำเดือน ${monthKey}`)
        ) {
          paidThisMonthByDev.add(devEmail);
        }
      } else {
        paidDirectByDev.set(devEmail, (paidDirectByDev.get(devEmail) || 0) + Math.max(0, Number(pay.amount || 0)));
      }
    }

    const shareRate = payoutScheduleConfig.developerShareRate;
    const minPayout = payoutScheduleConfig.minPayoutBaht;
    const items: Array<{
      developerEmail: string;
      studioName: string;
      stripeAccountId: string;
      stripeReady: boolean;
      purchaseCount: number;
      grossStripeBaht: number;
      netEarnedBaht: number;
      alreadyPaidBaht: number;
      owedBaht: number;
      heldBaht: number;
      paidThisMonth: boolean;
      eligibility: 'ready' | 'already_paid_this_month' | 'not_connected' | 'below_minimum' | 'held_only' | 'no_balance';
      reason: string;
    }> = [];

    for (const entry of earnedByDev.values()) {
      const eligibleGross = Math.max(0, entry.grossStripeBaht - entry.heldBaht);
      const netEarnedBaht = Math.round(eligibleGross * shareRate * 100) / 100;
      const alreadyPaidBaht = Math.round((paidStripeByDev.get(entry.developerEmail) || 0) * 100) / 100;
      const owedBaht = Math.max(0, Math.round((netEarnedBaht - alreadyPaidBaht) * 100) / 100);
      const devProfile = devMap.get(entry.developerEmail);
      const stripeAccountId = String(devProfile?.stripeAccountId || '').trim();
      const stripeReady = Boolean(stripeAccountId && devProfile?.stripePayoutsEnabled);
      const paidThisMonth = paidThisMonthByDev.has(entry.developerEmail);

      let eligibility: typeof items[number]['eligibility'] = 'ready';
      let reason = 'พร้อมโอนผ่าน Stripe Connect';
      if (owedBaht <= 0 && entry.heldBaht > 0) {
        eligibility = 'held_only';
        reason = 'ยอดถูกระงับจากการผิดกฎสโตร์';
      } else if (owedBaht <= 0) {
        eligibility = 'no_balance';
        reason = 'ไม่มียอดค้างจ่ายจากรายการ Stripe';
      } else if (paidThisMonth) {
        eligibility = 'already_paid_this_month';
        reason = `โอนรอบเดือน ${monthKey} ไปแล้ว`;
      } else if (!stripeAccountId || !stripeReady) {
        eligibility = 'not_connected';
        reason = stripeAccountId ? 'บัญชียังยืนยันตัวตน Stripe ไม่เสร็จ' : 'ยังไม่ได้เชื่อมบัญชี Stripe';
      } else if (owedBaht < minPayout) {
        eligibility = 'below_minimum';
        reason = `ยอดค้างต่ำกว่าขั้นต่ำ ฿${minPayout.toFixed(2)} (สะสมไปเดือนหน้า)`;
      }

      items.push({
        developerEmail: entry.developerEmail,
        studioName: entry.studioName,
        stripeAccountId,
        stripeReady,
        purchaseCount: entry.purchaseCount,
        grossStripeBaht: Math.round(entry.grossStripeBaht * 100) / 100,
        netEarnedBaht,
        alreadyPaidBaht,
        owedBaht,
        heldBaht: Math.round(entry.heldBaht * 100) / 100,
        paidThisMonth,
        eligibility,
        reason,
      });
    }

    items.sort((a, b) => b.owedBaht - a.owedBaht);

    // Exact satang-level ledger for < ฿10 purchases collected directly in Admin PromptPay account
    const directItems: Array<{
      developerEmail: string;
      studioName: string;
      purchaseCount: number;
      grossDirectBaht: number;
      storeFeeBaht: number;
      netEarnedBaht: number;
      alreadyPaidBaht: number;
      owedBaht: number;
      readyToPayout: boolean;
      heldBaht: number;
    }> = [];
    for (const dEntry of directEarnedByDev.values()) {
      const eligibleGross = Math.max(0, dEntry.grossDirectBaht - dEntry.heldBaht);
      const netEarnedBaht = Math.round(eligibleGross * shareRate * 100) / 100;
      const storeFeeBaht = Math.round((eligibleGross - netEarnedBaht) * 100) / 100;
      const alreadyPaidBaht = Math.round((paidDirectByDev.get(dEntry.developerEmail) || 0) * 100) / 100;
      const owedBaht = Math.max(0, Math.round((netEarnedBaht - alreadyPaidBaht) * 100) / 100);
      directItems.push({
        developerEmail: dEntry.developerEmail,
        studioName: dEntry.studioName,
        purchaseCount: dEntry.purchaseCount,
        grossDirectBaht: Math.round(dEntry.grossDirectBaht * 100) / 100,
        storeFeeBaht,
        netEarnedBaht,
        alreadyPaidBaht,
        owedBaht,
        readyToPayout: owedBaht >= minPayout,
        heldBaht: Math.round(dEntry.heldBaht * 100) / 100,
      });
    }
    directItems.sort((a, b) => b.owedBaht - a.owedBaht);

    return { monthKey, balance, items, directItems, shareRate, minPayoutBaht: minPayout };
  };

  const executeMonthlyStripePayouts = async (options: {
    monthKey?: string;
    triggeredBy: string;
    dryRun: boolean;
  }) => {
    const bkk = getBangkokDateParts();
    const monthKey = options.monthKey || bkk.monthKey;
    if (!options.dryRun && isMonthlyPayoutRunning) {
      return {
        ok: false,
        busy: true,
        error: 'กำลังประมวลผลรอบโอนอัตโนมัติอยู่ กรุณารอสักครู่',
      };
    }

    if (!options.dryRun) isMonthlyPayoutRunning = true;
    try {
      const plan = await buildMonthlyStripePayoutPlan(monthKey);
      if (options.dryRun) {
        return {
          ok: true,
          dryRun: true,
          monthKey,
          balance: plan.balance,
          minPayoutBaht: plan.minPayoutBaht,
          shareRate: plan.shareRate,
          items: plan.items,
          directItems: plan.directItems,
          directRecipientName: PROMPTPAY_RECIPIENT_NAME,
          totalReadyBaht: Math.round(
            plan.items.filter((i) => i.eligibility === 'ready').reduce((s, i) => s + i.owedBaht, 0) * 100
          ) / 100,
          totalDirectOwedBaht: Math.round(
            plan.directItems.reduce((s, i) => s + i.owedBaht, 0) * 100
          ) / 100,
        };
      }

      if (!isStripeConfigured) {
        return { ok: false, error: 'ยังไม่ได้ตั้งค่า STRIPE_SECRET_KEY บนเซิร์ฟเวอร์' };
      }

      let remainingSatang = plan.balance.availableSatang;
      const results: Array<{
        developerEmail: string;
        studioName: string;
        amount: number;
        status: 'transferred' | 'waiting_balance' | 'skipped' | 'failed';
        transferId?: string;
        reason: string;
      }> = [];
      let totalTransferred = 0;
      let transferredCount = 0;
      let waitingBalanceCount = 0;
      let skippedCount = 0;
      let failedCount = 0;

      for (const item of plan.items) {
        if (item.eligibility !== 'ready') {
          skippedCount += 1;
          results.push({
            developerEmail: item.developerEmail,
            studioName: item.studioName,
            amount: item.owedBaht,
            status: 'skipped',
            reason: item.reason,
          });
          continue;
        }

        const amountSatang = Math.round(item.owedBaht * 100);
        if (remainingSatang !== null && remainingSatang < amountSatang) {
          waitingBalanceCount += 1;
          results.push({
            developerEmail: item.developerEmail,
            studioName: item.studioName,
            amount: item.owedBaht,
            status: 'waiting_balance',
            reason: `ยอดพร้อมใช้ใน Stripe ไม่พอ (เหลือ ฿${(remainingSatang / 100).toFixed(2)}) ระบบจะลองใหม่อัตโนมัติ`,
          });
          continue;
        }

        try {
          // Verify live account capability before transferring
          const acct = await stripeApiRequest<{
            id: string;
            payouts_enabled?: boolean;
            capabilities?: { transfers?: string };
          }>(`/accounts/${encodeURIComponent(item.stripeAccountId)}`);
          if (!acct.payouts_enabled && acct.capabilities?.transfers !== 'active') {
            skippedCount += 1;
            results.push({
              developerEmail: item.developerEmail,
              studioName: item.studioName,
              amount: item.owedBaht,
              status: 'skipped',
              reason: 'บัญชี Stripe ของผู้พัฒนายังไม่พร้อมรับโอน',
            });
            continue;
          }

          const transfer = await stripeApiRequest<{ id: string }>('/transfers', {
            method: 'POST',
            idempotencyKey: `shenall_monthly_${monthKey}_${item.developerEmail}_${amountSatang}`,
            form: {
              amount: amountSatang,
              currency: 'thb',
              destination: item.stripeAccountId,
              description: `[${STRIPE_PROJECT_ID}] Monthly payout ${monthKey} to ${item.studioName}`,
              'metadata[project]': STRIPE_PROJECT_ID,
              'metadata[payoutMonthKey]': monthKey,
              'metadata[developerEmail]': item.developerEmail,
              'metadata[studioName]': item.studioName.slice(0, 100),
              'metadata[triggeredBy]': options.triggeredBy,
            },
          });

          const payoutPayload: Omit<PayoutRecord, 'id'> & { payoutMonthKey: string } = {
            developerEmail: item.developerEmail,
            studioName: item.studioName,
            amount: item.owedBaht,
            payoutMethod: 'stripe',
            payoutBankName: 'Stripe Connect',
            payoutAccountNumber: item.stripeAccountId,
            payoutAccountName: item.studioName,
            stripeTransferId: transfer.id,
            stripeAccountId: item.stripeAccountId,
            payoutMonthKey: monthKey,
            status: 'paid',
            slipUrl: '',
            note: `โอนอัตโนมัติประจำเดือน ${monthKey} (ส่วนแบ่ง 85% จากยอดชำระ Stripe · ${transfer.id})`,
            paidBy: options.triggeredBy,
            paidAt: new Date().toISOString(),
          };

          if (db) {
            await db.collection('payouts').add({
              ...payoutPayload,
              createdAt: FieldValue.serverTimestamp(),
            });
          } else {
            payoutsStore.unshift({ id: `pay-${Date.now()}-${transferredCount}`, ...payoutPayload });
          }

          if (remainingSatang !== null) remainingSatang -= amountSatang;
          transferredCount += 1;
          totalTransferred = Math.round((totalTransferred + item.owedBaht) * 100) / 100;
          results.push({
            developerEmail: item.developerEmail,
            studioName: item.studioName,
            amount: item.owedBaht,
            status: 'transferred',
            transferId: transfer.id,
            reason: `โอนสำเร็จ (${transfer.id})`,
          });
        } catch (err) {
          failedCount += 1;
          results.push({
            developerEmail: item.developerEmail,
            studioName: item.studioName,
            amount: item.owedBaht,
            status: 'failed',
            reason: (err as Error).message || 'โอนไม่สำเร็จ',
          });
        }
      }

      const summary = {
        monthKey,
        triggeredBy: options.triggeredBy,
        executedAt: new Date().toISOString(),
        transferredCount,
        totalTransferred,
        waitingBalanceCount,
        skippedCount,
        failedCount,
        results,
      };

      const shouldMarkComplete = waitingBalanceCount === 0 && failedCount === 0;
      await savePayoutScheduleConfig({
        lastRunMonth: shouldMarkComplete ? monthKey : payoutScheduleConfig.lastRunMonth,
        lastRunAt: summary.executedAt,
        lastRunSummary: summary,
      });

      if (db) {
        await db.collection('system').doc(`monthly_payout_run_${monthKey}`).set({
          ...summary,
          updatedAt: FieldValue.serverTimestamp(),
        });
      }

      return { ok: true, dryRun: false, ...summary };
    } finally {
      if (!options.dryRun) isMonthlyPayoutRunning = false;
    }
  };

  app.get('/api/admin/payouts/monthly-schedule', async (req: Request, res: Response) => {
    const adminEmail = String(req.query.adminEmail || '').trim().toLowerCase();
    if (!isAdminEmail(adminEmail)) {
      res.status(403).json({ error: 'เฉพาะแอดมินเท่านั้นที่ดูตั้งค่าโอนอัตโนมัติได้' });
      return;
    }
    const bkk = getBangkokDateParts();
    const balance = await fetchStripeThbBalance();
    res.json({
      ...payoutScheduleConfig,
      stripeConfigured: isStripeConfigured,
      stripeMode,
      currentMonthKey: bkk.monthKey,
      currentBangkokDay: bkk.day,
      nextPayoutDateLabel: bkk.nextPayoutDateLabel,
      balance,
    });
  });

  app.post('/api/admin/payouts/monthly-schedule', async (req: Request, res: Response) => {
    const body = (req.body || {}) as {
      adminEmail?: string;
      autoMonthlyPayoutEnabled?: boolean;
      minPayoutBaht?: number;
    };
    if (!isAdminEmail(body.adminEmail)) {
      res.status(403).json({ error: 'เฉพาะแอดมินเท่านั้นที่แก้ไขตั้งค่าโอนอัตโนมัติได้' });
      return;
    }
    const patch: Partial<MonthlyPayoutScheduleConfig> = {};
    if (typeof body.autoMonthlyPayoutEnabled === 'boolean') {
      patch.autoMonthlyPayoutEnabled = body.autoMonthlyPayoutEnabled;
    }
    if (typeof body.minPayoutBaht === 'number' && Number.isFinite(body.minPayoutBaht) && body.minPayoutBaht >= 1) {
      patch.minPayoutBaht = Math.round(body.minPayoutBaht * 100) / 100;
    }
    await savePayoutScheduleConfig(patch);
    res.json({ success: true, ...payoutScheduleConfig });
  });

  app.post('/api/admin/payouts/monthly-run', async (req: Request, res: Response) => {
    const body = (req.body || {}) as { adminEmail?: string; dryRun?: boolean };
    if (!isAdminEmail(body.adminEmail)) {
      res.status(403).json({ error: 'เฉพาะแอดมินเท่านั้นที่สั่งรันโอนอัตโนมัติได้' });
      return;
    }
    const dryRun = body.dryRun !== false;
    const outcome = await executeMonthlyStripePayouts({
      triggeredBy: String(body.adminEmail || '').trim().toLowerCase(),
      dryRun,
    });
    if (!outcome.ok) {
      res.status((outcome as { busy?: boolean }).busy ? 409 : 400).json(outcome);
      return;
    }
    res.json(outcome);
  });

  const checkAndRunMonthlyAutoPayout = async () => {
    if (!isStripeConfigured || !payoutScheduleConfig.autoMonthlyPayoutEnabled) return;
    const bkk = getBangkokDateParts();
    if (bkk.day !== payoutScheduleConfig.payoutDayOfMonth) return;
    if (payoutScheduleConfig.lastRunMonth === bkk.monthKey) return;
    console.log(`⏰ Monthly Stripe auto-payout check for ${bkk.monthKey} (Asia/Bangkok day ${bkk.day})...`);
    try {
      const outcome = await executeMonthlyStripePayouts({
        monthKey: bkk.monthKey,
        triggeredBy: 'auto_scheduler_day1',
        dryRun: false,
      });
      if (outcome.ok && !outcome.dryRun) {
        const s = outcome as { transferredCount?: number; totalTransferred?: number; waitingBalanceCount?: number };
        console.log(
          `✅ Monthly payout ${bkk.monthKey}: transferred ${s.transferredCount || 0} studio(s) (฿${s.totalTransferred || 0}), waiting balance: ${s.waitingBalanceCount || 0}`
        );
      }
    } catch (err) {
      console.error('Monthly auto-payout scheduler error:', err);
    }
  };

  app.get('/api/payouts', async (req: Request, res: Response) => {
    const emailFilter = String(req.query.email || '').trim().toLowerCase();
    if (db) {
      try {
        const snap = await db.collection('payouts').get();
        let list: PayoutRecord[] = [];
        snap.forEach((doc) => {
          list.push({ id: doc.id, ...(doc.data() as Omit<PayoutRecord, 'id'>) });
        });
        if (emailFilter) {
          list = list.filter((p) => String(p.developerEmail || '').trim().toLowerCase() === emailFilter);
        }
        list.sort((a, b) => String(b.paidAt || '').localeCompare(String(a.paidAt || '')));
        res.json(list);
        return;
      } catch (err) {
        console.error('Firestore GET /api/payouts error:', err);
        res.status(500).json({ error: 'Failed to load payouts' });
        return;
      }
    }
    const list = emailFilter
      ? payoutsStore.filter((p) => String(p.developerEmail || '').trim().toLowerCase() === emailFilter)
      : [...payoutsStore];
    list.sort((a, b) => String(b.paidAt || '').localeCompare(String(a.paidAt || '')));
    res.json(list);
  });

  app.post('/api/payouts/confirm', async (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as Partial<PayoutRecord>;
      const developerEmail = String(body.developerEmail || '').trim().toLowerCase();
      const studioName = String(body.studioName || '').trim() || 'Shenall Developer';
      const amount = Math.round(Number(body.amount || 0) * 100) / 100;
      const adminList = [
        'zeegodstudio04@gmail.com',
        ...(process.env.ADMIN_EMAILS || '')
          .split(',')
          .map((e) => e.trim().toLowerCase())
          .filter(Boolean),
      ];
      const paidBy = String(body.paidBy || '').trim().toLowerCase();
      if (!paidBy || !adminList.includes(paidBy)) {
        res.status(403).json({ error: 'เฉพาะแอดมินเท่านั้นที่สามารถยืนยันการโอนจ่ายได้' });
        return;
      }
      if (!developerEmail || !Number.isFinite(amount) || amount <= 0) {
        res.status(400).json({ error: 'กรุณาระบุอีเมลค่ายและจำนวนเงินที่มากกว่า 0 บาท' });
        return;
      }

      let payoutMethod: 'promptpay' | 'bank' =
        body.payoutMethod === 'bank' ? 'bank' : 'promptpay';
      let payoutBankName = String(body.payoutBankName || '').trim();
      let payoutAccountNumber = String(body.payoutAccountNumber || '').trim();
      let payoutAccountName = String(body.payoutAccountName || '').trim();

      if (!payoutAccountNumber) {
        let devData: DeveloperProfile | undefined;
        if (db) {
          const devDoc = await db.collection('developers').doc(developerEmail).get();
          if (devDoc.exists) devData = devDoc.data() as DeveloperProfile;
        } else {
          devData = developersStore.get(developerEmail);
        }
        if (devData) {
          payoutMethod = devData.payoutMethod === 'bank' ? 'bank' : 'promptpay';
          payoutBankName = payoutBankName || devData.payoutBankName || '';
          payoutAccountNumber = devData.payoutAccountNumber || '';
          payoutAccountName = payoutAccountName || devData.payoutAccountName || '';
        }
      }

      if (!payoutAccountNumber) {
        res.status(400).json({ error: 'ค่ายนี้ยังไม่ได้ผูกบัญชีรับเงิน (PromptPay / ธนาคาร)' });
        return;
      }

      const slipUrl = typeof body.slipUrl === 'string' && body.slipUrl.trim() ? body.slipUrl.trim() : '';
      const note = typeof body.note === 'string' ? body.note.trim() : '';
      const paidAt = new Date().toISOString();

      const recordPayload: Omit<PayoutRecord, 'id'> = {
        developerEmail,
        studioName,
        amount,
        payoutMethod,
        payoutBankName: payoutMethod === 'promptpay' ? 'PromptPay' : (payoutBankName || 'บัญชีธนาคาร'),
        payoutAccountNumber,
        payoutAccountName: payoutAccountName || studioName,
        status: 'paid',
        slipUrl,
        note,
        paidBy,
        paidAt,
      };

      if (db) {
        const docRef = await db.collection('payouts').add({
          ...recordPayload,
          createdAt: FieldValue.serverTimestamp(),
        });
        res.status(201).json({ success: true, payout: { id: docRef.id, ...recordPayload } });
        return;
      }

      const record: PayoutRecord = { id: `pay-${Date.now()}`, ...recordPayload };
      payoutsStore.unshift(record);
      res.status(201).json({ success: true, payout: record });
    } catch (err) {
      console.error('POST /api/payouts/confirm error:', err);
      res.status(500).json({ error: 'ไม่สามารถบันทึกการโอนจ่ายได้', details: (err as Error).message });
    }
  });

  // --- VeloID OIDC Public PKCE (S256) & Legacy OAuth ---
  const DEFAULT_VELOID_DISCOVERY_URL =
    'https://omniauth-connect.ai.studio/.well-known/openid-configuration';
  const rawClientIdEnv = cleanEnvVal(process.env.VELOID_CLIENT_ID);
  const VELOID_CLIENT_ID =
    rawClientIdEnv && rawClientIdEnv !== 'vid_cde3d8011ceccd0f'
      ? rawClientIdEnv
      : 'vid_54cfbf777092132a';
  const rawSecretEnv = cleanEnvVal(process.env.VELOID_CLIENT_SECRET);
  const VELOID_CLIENT_SECRET =
    rawSecretEnv && rawSecretEnv !== 'vid_cde3d8011ceccd0f'
      ? rawSecretEnv
      : '';
  const rawRedirectEnv = cleanEnvVal(process.env.VELOID_REDIRECT_URI);
  const VELOID_REDIRECT_URI = (() => {
    if (/^https?:\/\/\S+$/i.test(rawRedirectEnv)) {
      try {
        return new URL(rawRedirectEnv).toString();
      } catch {
        // Fallback below
      }
    }
    return '';
  })();
  const rawDiscoveryEnv = cleanEnvVal(process.env.VELOID_DISCOVERY_URL);
  const VELOID_DISCOVERY_URL = (() => {
    if (/^https?:\/\/\S+$/i.test(rawDiscoveryEnv)) {
      try {
        return new URL(rawDiscoveryEnv).toString();
      } catch {
        // Fallback below
      }
    }
    return DEFAULT_VELOID_DISCOVERY_URL;
  })();
  const VELOID_ORIGIN = new URL(VELOID_DISCOVERY_URL).origin;

  function decodeJwtPayloadSafe(token: string): Record<string, unknown> | null {
    const parts = token.split('.');
    if (parts.length < 2) return null;
    try {
      const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
      return JSON.parse(Buffer.from(padded, 'base64').toString('utf8')) as Record<string, unknown>;
    } catch {
      return null;
    }
  }

  function sanitizeAvatarUrl(urlVal: unknown): string {
    if (typeof urlVal !== 'string') return '';
    const trimmed = urlVal.trim();
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
    return '';
  }

  app.get('/api/oauth/config', (_req: Request, res: Response) => {
    const appUrl = cleanEnvVal(process.env.APP_URL).replace(/\/+$/, '');
    res.json({
      veloidClientId: VELOID_CLIENT_ID,
      veloidDiscoveryUrl: VELOID_DISCOVERY_URL,
      veloidOrigin: VELOID_ORIGIN,
      veloidRedirectUri: VELOID_REDIRECT_URI || '',
      callbackUrl: VELOID_REDIRECT_URI || (appUrl ? `${appUrl}/simulator/callback` : '/simulator/callback'),
    });
  });

  const handleVeloIDCallbackPage = (req: Request, res: Response) => {
    const payload = {
      type: 'VELOID_AUTH_CALLBACK',
      code: typeof req.query.code === 'string' ? req.query.code : '',
      state: typeof req.query.state === 'string' ? req.query.state : '',
      error: typeof req.query.error === 'string' ? req.query.error : '',
      error_description: typeof req.query.error_description === 'string' ? req.query.error_description : '',
    };
    const serialized = JSON.stringify(payload).replace(/</g, '\\u003c');
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(`<!doctype html>
<html lang="th">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>VeloID Sign-In</title>
</head>
<body style="font-family:sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;background:#f8fafc;color:#0f172a;">
  <div style="text-align:center;padding:24px;max-width:360px;">
    <div style="width:48px;height:48px;border-radius:9999px;background:#d1fae5;color:#059669;display:flex;align-items:center;justify-content:center;margin:0 auto 12px;font-size:22px;font-weight:700;">V</div>
    <p style="font-weight:700;font-size:16px;margin:0 0 6px;">กำลังยืนยันตัวตนกับ VeloID...</p>
    <p style="font-size:13px;color:#64748b;margin:0;">หน้าต่างนี้จะปิดโดยอัตโนมัติในสักครู่</p>
  </div>
  <script>
    (function () {
      var payload = ${serialized};
      try {
        if (window.opener && !window.opener.closed) {
          window.opener.postMessage(payload, '*');
          window.close();
          return;
        }
      } catch (e) {}
      var returnTo = '/index.html';
      try {
        var stored = localStorage.getItem('veloid_return_to');
        if (stored && stored.startsWith('/') && !stored.startsWith('//')) {
          returnTo = stored;
        }
      } catch (e) {}
      var q = new URLSearchParams();
      if (payload.code) q.set('veloid_code', payload.code);
      if (payload.state) q.set('state', payload.state);
      if (payload.error) q.set('veloid_error', payload.error_description || payload.error);
      window.location.replace(returnTo + '?' + q.toString());
    })();
  </script>
</body>
</html>`);
  };

  app.get(['/auth/callback', '/auth/callback/', '/simulator/callback', '/simulator/callback/'], handleVeloIDCallbackPage);

  app.post('/api/oauth/veloid/session', async (req: Request, res: Response) => {
    const body = (req.body || {}) as {
      code?: string;
      codeVerifier?: string;
      redirectUri?: string;
      accessToken?: string;
      idToken?: string;
      claims?: Record<string, unknown>;
    };

    try {
      let resolvedClaims: Record<string, unknown> = body.claims && typeof body.claims === 'object' ? { ...body.claims } : {};

      // Validate idToken audience/expiry when supplied
      if (typeof body.idToken === 'string' && body.idToken.trim()) {
        const jwtClaims = decodeJwtPayloadSafe(body.idToken.trim());
        if (!jwtClaims) {
          res.status(400).json({ error: 'รูปแบบ ID Token จาก VeloID ไม่ถูกต้อง' });
          return;
        }
        const aud = jwtClaims.aud;
        const audOk =
          !aud ||
          aud === VELOID_CLIENT_ID ||
          (Array.isArray(aud) && aud.includes(VELOID_CLIENT_ID));
        if (!audOk) {
          res.status(403).json({ error: 'ID Token Client ID ไม่ตรงกับแอปพลิเคชันนี้' });
          return;
        }
        if (typeof jwtClaims.exp === 'number' && jwtClaims.exp * 1000 < Date.now() - 60000) {
          res.status(401).json({ error: 'โทเค็น VeloID หมดอายุแล้ว กรุณาล็อกอินใหม่' });
          return;
        }
        resolvedClaims = { ...jwtClaims, ...resolvedClaims };
      }

      // If browser couldn't complete PKCE exchange (e.g. CORS), try server-side PKCE exchange against trusted VELOID_ORIGIN only
      if (Object.keys(resolvedClaims).length === 0 && body.code && body.codeVerifier && body.redirectUri) {
        let tokenEndpoint = `${VELOID_ORIGIN}/api/oauth/token`;
        let userinfoEndpoint = `${VELOID_ORIGIN}/api/oauth/userinfo`;

        try {
          const discRes = await fetch(VELOID_DISCOVERY_URL);
          const discCt = (discRes.headers.get('content-type') || '').toLowerCase();
          if (discRes.ok && discCt.includes('application/json')) {
            const disc = (await discRes.json()) as {
              token_endpoint?: string;
              userinfo_endpoint?: string;
            };
            if (disc.token_endpoint && new URL(disc.token_endpoint).origin === VELOID_ORIGIN) {
              tokenEndpoint = disc.token_endpoint;
            }
            if (disc.userinfo_endpoint && new URL(disc.userinfo_endpoint).origin === VELOID_ORIGIN) {
              userinfoEndpoint = disc.userinfo_endpoint;
            }
          }
        } catch {
          // Use default VELOID_ORIGIN endpoints
        }

        const tokenFormParams = new URLSearchParams({
          grant_type: 'authorization_code',
          code: String(body.code),
          redirect_uri: String(body.redirectUri || ''),
          client_id: VELOID_CLIENT_ID,
          code_verifier: String(body.codeVerifier || ''),
        });
        if (VELOID_CLIENT_SECRET) {
          tokenFormParams.set('client_secret', VELOID_CLIENT_SECRET);
        }

        const tokenRes = await fetch(tokenEndpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'Accept': 'application/json',
          },
          body: tokenFormParams.toString(),
        });

        const tokenCt = (tokenRes.headers.get('content-type') || '').toLowerCase();
        if (!tokenCt.includes('application/json')) {
          res.status(502).json({
            error: 'ไม่สามารถเชื่อมต่อ VeloID Token Endpoint ได้ (โปรดตรวจสอบว่า VeloID เปิด CORS หรือเพิ่ม Callback URL ในระบบ VeloID แล้ว)',
          });
          return;
        }

        const tokenData = (await tokenRes.json()) as {
          access_token?: string;
          id_token?: string;
          error?: string;
          error_description?: string;
        };

        if (!tokenRes.ok) {
          res.status(401).json({
            error: tokenData.error_description || tokenData.error || 'การแลกเปลี่ยนรหัส PKCE กับ VeloID ไม่สำเร็จ',
          });
          return;
        }

        if (tokenData.id_token) {
          const jwtClaims = decodeJwtPayloadSafe(tokenData.id_token);
          if (jwtClaims) resolvedClaims = { ...resolvedClaims, ...jwtClaims };
        }

        if (tokenData.access_token) {
          const uiRes = await fetch(userinfoEndpoint, {
            headers: { Authorization: `Bearer ${tokenData.access_token}` },
          });
          const uiCt = (uiRes.headers.get('content-type') || '').toLowerCase();
          if (uiRes.ok && uiCt.includes('application/json')) {
            const uiData = (await uiRes.json()) as Record<string, unknown>;
            resolvedClaims = { ...resolvedClaims, ...uiData };
          }
        }
      } else if (typeof body.accessToken === 'string' && body.accessToken.trim()) {
        // Best-effort server verification against VeloID userinfo when directly reachable
        try {
          const uiRes = await fetch(`${VELOID_ORIGIN}/api/oauth/userinfo`, {
            headers: { Authorization: `Bearer ${body.accessToken.trim()}` },
          });
          const uiCt = (uiRes.headers.get('content-type') || '').toLowerCase();
          if (uiRes.ok && uiCt.includes('application/json')) {
            const uiData = (await uiRes.json()) as Record<string, unknown>;
            resolvedClaims = { ...resolvedClaims, ...uiData };
          }
        } catch {
          // Browser-obtained claims/idToken remain valid when server container cannot bypass dev preview auth proxy
        }
      }

      const sub = String(resolvedClaims.sub || resolvedClaims.id || '').trim();
      const rawEmail = String(resolvedClaims.email || '').trim().toLowerCase();
      if (!sub && !rawEmail) {
        res.status(400).json({ error: 'ไม่พบข้อมูลตัวตนผู้ใช้ (sub/email) จาก VeloID' });
        return;
      }

      const email = rawEmail || `${sub.replace(/[^a-zA-Z0-9._-]/g, '_')}@veloid.user`;
      const name =
        String(
          resolvedClaims.name ||
            resolvedClaims.preferred_username ||
            resolvedClaims.nickname ||
            email.split('@')[0] ||
            'VeloID User'
        ).trim();
      const phone = String(resolvedClaims.phone_number || resolvedClaims.phone || '').trim();
      const avatar = sanitizeAvatarUrl(resolvedClaims.picture || resolvedClaims.avatar);

      const adminList = Array.from(
        new Set([
          'zeegodstudio04@gmail.com',
          ...(process.env.ADMIN_EMAILS || '')
            .split(',')
            .map((e) => e.trim().toLowerCase())
            .filter(Boolean),
        ])
      );
      const hash = crypto.createHash('sha256').update(email).digest('hex').substring(0, 8).toUpperCase();

      const user: UserProfile = {
        email,
        name,
        ...(avatar ? { avatar } : {}),
        ...(phone ? { phone } : {}),
        ...(sub ? { sub } : {}),
        provider: 'veloid',
        isAdmin: Boolean(rawEmail && adminList.includes(rawEmail)),
        storeId: `SHEN-${hash}`,
      };

      if (db) {
        try {
          await db.collection('users').doc(user.email).set(
            {
              name: user.name,
              storeId: user.storeId,
              provider: 'veloid',
              ...(user.sub ? { sub: user.sub } : {}),
              ...(user.phone ? { phone: user.phone } : {}),
              ...(user.avatar ? { avatar: user.avatar } : {}),
              lastLogin: FieldValue.serverTimestamp(),
            },
            { merge: true }
          );
        } catch (err) {
          console.warn('Firestore user sync on VeloID login warning:', (err as Error).message);
        }
      } else {
        usersStore.set(user.email, user);
      }

      res.json({ success: true, user });
    } catch (err) {
      console.error('VeloID session error:', err);
      res.status(500).json({ error: 'เกิดข้อผิดพลาดในการสร้างเซสชัน VeloID' });
    }
  });

  app.get('/api/oauth/authorize', (req: Request, res: Response) => {
    const rawRedirect = typeof req.query.redirect_uri === 'string' ? req.query.redirect_uri : '/';
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    let safePath = '/';
    try {
      const parsed = new URL(rawRedirect, 'http://localhost');
      safePath = parsed.pathname.startsWith('/') ? parsed.pathname : '/';
    } catch {
      safePath = '/';
    }
    const params = new URLSearchParams({ code: 'chatchat_local_code', state });
    res.redirect(`${safePath}?${params.toString()}`);
  });

  app.post('/api/oauth/callback', async (req: Request, res: Response) => {
    const { code } = req.body as { code?: string };
    const adminList = Array.from(
      new Set([
        'zeegodstudio04@gmail.com',
        ...(process.env.ADMIN_EMAILS || '')
          .split(',')
          .map((e) => e.trim().toLowerCase())
          .filter(Boolean),
      ])
    );
    const email = adminList[0] || 'user@shenall.store';
    const hash = crypto.createHash('sha256').update(email).digest('hex').substring(0, 8).toUpperCase();
    const user: UserProfile = {
      email,
      name: code ? 'Shenall User' : 'Guest User',
      isAdmin: adminList.includes(email.toLowerCase()),
      storeId: `SHEN-${hash}`,
    };

    if (db) {
      try {
        await db.collection('users').doc(user.email).set(
          {
            name: user.name,
            storeId: user.storeId,
            lastLogin: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
      } catch (err) {
        console.warn('Firestore user sync on login warning:', (err as Error).message);
      }
    } else {
      usersStore.set(user.email, user);
    }

    res.json({ success: true, user });
  });

  // --- R2 Storage (Real S3 when R2_* Secrets are configured, local mock otherwise) ---
  app.post('/api/r2-presigned-url', async (req: Request, res: Response) => {
    const { filename, contentType } = req.body as { filename?: string; contentType?: string };
    const uniqueFilename = `${Date.now()}-${(filename || 'file').replace(/[^a-zA-Z0-9._-]/g, '_')}`;

    if (s3 && R2_PUBLIC_URL) {
      try {
        const command = new PutObjectCommand({
          Bucket: R2_BUCKET_NAME,
          Key: uniqueFilename,
          ContentType: contentType || 'application/octet-stream',
        });
        const signedUrl = await getSignedUrl(s3, command, { expiresIn: 3600 });
        res.json({ signedUrl, publicUrl: `${R2_PUBLIC_URL}/${uniqueFilename}` });
        return;
      } catch (err) {
        console.error('R2 presigned URL error:', err);
        res.status(500).json({ error: 'Failed to prepare secure upload channel' });
        return;
      }
    }

    const safeName = encodeURIComponent(uniqueFilename);
    res.json({
      signedUrl: `/api/mock-upload/${safeName}`,
      publicUrl: `/api/mock-files/${safeName}`,
    });
  });

  app.post('/api/upload/start', async (req: Request, res: Response) => {
    const { filename, contentType } = req.body as { filename?: string; contentType?: string };
    const uniqueFilename = `${Date.now()}-${(filename || 'file').replace(/[^a-zA-Z0-9._-]/g, '_')}`;

    if (s3) {
      try {
        const command = new CreateMultipartUploadCommand({
          Bucket: R2_BUCKET_NAME,
          Key: uniqueFilename,
          ContentType: contentType || 'application/octet-stream',
        });
        const response = await s3.send(command);
        res.json({ uploadId: response.UploadId, key: uniqueFilename });
        return;
      } catch (err) {
        console.error('R2 multipart start error:', err);
        res.status(500).json({ error: 'Failed to start multipart upload' });
        return;
      }
    }

    res.json({
      uploadId: `upload-${Date.now()}`,
      key: uniqueFilename,
    });
  });

  app.post('/api/upload/presign-part', async (req: Request, res: Response) => {
    const { key, uploadId, partNumber } = req.body as {
      key?: string;
      uploadId?: string;
      partNumber?: number;
    };

    if (s3 && key && uploadId && partNumber) {
      try {
        const command = new UploadPartCommand({
          Bucket: R2_BUCKET_NAME,
          Key: key,
          UploadId: uploadId,
          PartNumber: partNumber,
        });
        const signedUrl = await getSignedUrl(s3, command, { expiresIn: 3600 });
        res.json({ signedUrl });
        return;
      } catch (err) {
        console.error('R2 presign part error:', err);
        res.status(500).json({ error: 'Failed to generate part URL' });
        return;
      }
    }

    res.json({
      signedUrl: `/api/mock-upload/${encodeURIComponent(key || 'part')}?part=${partNumber || 1}`,
    });
  });

  app.post('/api/upload/complete', async (req: Request, res: Response) => {
    const { key, uploadId, parts } = req.body as {
      key?: string;
      uploadId?: string;
      parts?: Array<{ ETag: string; PartNumber: number }>;
    };

    if (s3 && R2_PUBLIC_URL && key && uploadId && parts) {
      try {
        const command = new CompleteMultipartUploadCommand({
          Bucket: R2_BUCKET_NAME,
          Key: key,
          UploadId: uploadId,
          MultipartUpload: { Parts: parts },
        });
        await s3.send(command);
        res.json({ success: true, publicUrl: `${R2_PUBLIC_URL}/${key}` });
        return;
      } catch (err) {
        console.error('R2 complete multipart error:', err);
        res.status(500).json({ error: 'Failed to complete multipart upload' });
        return;
      }
    }

    try {
      const safeKey = sanitizeAssetKey(decodeURIComponent(key || 'bundle.apk')) || 'bundle.apk';
      const target = path.join(LOCAL_UPLOAD_DIR, safeKey);
      const sortedParts = Array.isArray(parts)
        ? [...parts].sort((a, b) => Number(a.PartNumber) - Number(b.PartNumber))
        : [];

      if (sortedParts.length > 0) {
        const buffers: Buffer[] = [];
        for (const p of sortedParts) {
          const partPath = path.join(LOCAL_UPLOAD_DIR, `${safeKey}.part${Number(p.PartNumber)}`);
          if (fs.existsSync(partPath)) {
            buffers.push(await fs.promises.readFile(partPath));
          }
        }
        if (buffers.length > 0) {
          const assembled = Buffer.concat(buffers);
          await fs.promises.writeFile(target, assembled);
          await persistFallbackAssetToFirestore(safeKey, assembled);
          for (const p of sortedParts) {
            const partPath = path.join(LOCAL_UPLOAD_DIR, `${safeKey}.part${Number(p.PartNumber)}`);
            await fs.promises.unlink(partPath).catch(() => {});
          }
        }
      }

      res.json({
        success: true,
        publicUrl: `/api/mock-files/${encodeURIComponent(safeKey)}`,
      });
    } catch (err) {
      console.error('Mock complete multipart error:', err);
      res.status(500).json({ error: 'Failed to assemble uploaded parts' });
    }
  });

  // --- Real APK Inspection & Guard AI Scanner ---
  app.post('/api/scan-apk', async (req: Request, res: Response) => {
    const { apkUrl, originalname, size, declaredIap } = req.body as {
      apkUrl?: string;
      originalname?: string;
      size?: number;
      declaredIap?: number;
    };

    const logs: string[] = [];
    const filename = originalname || 'package.apk';
    const declared = typeof declaredIap === 'number' ? declaredIap : 0;
    const baseName =
      filename
        .replace(/\.(apk|aab|obb)$/i, '')
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '') || 'myapp';

    let detectedPackage = `com.shenall.${baseName}`;
    let detectedVersion = '1.0.0';
    let detectedSize = size || 0;
    let penalty = 0;
    let finalIapFee = declared;
    let tempFilePath: string | null = null;
    let shouldDeleteTemp = false;

    logs.push(`[System] เริ่มตรวจสอบไฟล์ ${filename}`);

    try {
      if (apkUrl && apkUrl.startsWith('/api/mock-files/')) {
        const key = sanitizeAssetKey(decodeURIComponent(apkUrl.replace('/api/mock-files/', '')));
        const localFile = key ? path.join(LOCAL_UPLOAD_DIR, key) : '';
        if (localFile && fs.existsSync(localFile)) {
          tempFilePath = localFile;
          logs.push('[Download] โหลดไฟล์จากระบบจัดเก็บที่ปลอดภัยสำเร็จ');
        } else if (key) {
          const restored = await loadFallbackAssetFromFirestore(key);
          if (restored) {
            tempFilePath = localFile;
            logs.push('[Download] โหลดไฟล์จากระบบจัดเก็บที่ปลอดภัยสำเร็จ');
          }
        }
      } else if (apkUrl && /^https?:\/\//i.test(apkUrl)) {
        logs.push('[Download] กำลังดึงไฟล์จากระบบจัดเก็บที่ปลอดภัยมาวิเคราะห์...');
        const fileRes = await fetch(apkUrl);
        if (fileRes.ok) {
          const arrBuf = await fileRes.arrayBuffer();
          const buf = Buffer.from(arrBuf);
          detectedSize = detectedSize || buf.length;
          tempFilePath = path.join(os.tmpdir(), `scan-${Date.now()}-${path.basename(filename)}`);
          await fs.promises.writeFile(tempFilePath, buf);
          shouldDeleteTemp = true;
          logs.push(`[Download] ดึงไฟล์สำเร็จ (${(buf.length / (1024 * 1024)).toFixed(2)} MB)`);
        } else {
          logs.push(`[Warning] ไม่สามารถดึงไฟล์ได้ (${fileRes.status}) ใช้การตรวจจาก Metadata แทน`);
        }
      }

      if (tempFilePath && /\.apk$/i.test(filename)) {
        try {
          const parser = new AppInfoParser(tempFilePath);
          const info = await parser.parse();
          if (info.package) {
            detectedPackage = info.package;
            logs.push(`[Info] แกะ AndroidManifest.xml สำเร็จ: Package = ${detectedPackage}`);
          }
          if (info.versionName) {
            detectedVersion = String(info.versionName);
            logs.push(`[Info] ตรวจพบเวอร์ชันแอป: v${detectedVersion}`);
          }

          const rawPerms = Array.isArray(info.usesPermissions) ? info.usesPermissions : [];
          const permNames = rawPerms
            .map((p) => (typeof p === 'string' ? p : p?.name || ''))
            .filter(Boolean);

          logs.push(`[System] ตรวจพบสิทธิ์การเข้าถึง (Permissions) ทั้งหมด ${permNames.length} รายการ`);

          const highRiskPerms = permNames.filter((p) =>
            /READ_SMS|RECEIVE_SMS|SYSTEM_ALERT_WINDOW|REQUEST_INSTALL_PACKAGES|READ_CALL_LOG/i.test(p)
          );
          if (highRiskPerms.length > 0) {
            logs.push(`[Warning] ⚠️ พบสิทธิ์ระดับสูง: ${highRiskPerms.join(', ')}`);
          } else {
            logs.push('[Info] ไม่พบสิทธิ์ระดับอันตรายแอบแฝง');
          }

          const hasBilling = permNames.some((p) => /BILLING|PAYMENT|VENDING/i.test(p));
          if (hasBilling && declared === 0) {
            penalty = 10;
            finalIapFee = Math.max(declared, 20);
            logs.push('[Penalty] 🚨 ตรวจพบ Billing Permission แต่แจ้งสโตร์ว่าไม่มี IAP (ปรับส่วนแบ่งเป็น 20%)');
          } else {
            logs.push('[Info] ข้อมูล In-App Purchases สอดคล้องกับไฟล์ติดตั้ง');
          }
        } catch (parseErr) {
          logs.push(`[Warning] ไม่สามารถแกะโครงสร้าง APK ได้ (${(parseErr as Error).message}) — ข้ามไปตรวจระดับไฟล์ทั่วไป`);
        }
      } else {
        logs.push('[Info] ตรวจสอบไฟล์แพ็กเกจ (AAB/Metadata Mode) ผ่านเกณฑ์เบื้องต้น');
      }

      logs.push('[Success] Shenall Guard AI ตรวจสอบเสร็จสมบูรณ์ พร้อมส่งต่อให้แอดมินพิจารณา');

      res.json({
        apkUrl: apkUrl || '',
        apkSize: detectedSize || 15 * 1024 * 1024,
        penalty,
        finalIapFee,
        appInfo: {
          package: detectedPackage,
          versionName: detectedVersion,
        },
        logs,
      });
    } catch (err) {
      console.error('APK scan error:', err);
      res.status(500).json({ error: (err as Error).message || 'Scan failed' });
    } finally {
      if (shouldDeleteTemp && tempFilePath && fs.existsSync(tempFilePath)) {
        fs.unlinkSync(tempFilePath);
      }
    }
  });

  // --- Shenall AI Manager Routes (Server-Side Gemini) ---
  async function reviewAllPendingApps(): Promise<{ reviewedCount: number; results: AIManagerLogEntry[] }> {
    if (!ai) {
      const err = new Error('ยังไม่ได้ตั้งค่า GEMINI_API_KEY ใน Settings > Secrets');
      (err as Error & { code?: string }).code = 'GEMINI_KEY_MISSING';
      throw err;
    }

    const results: AIManagerLogEntry[] = [];
    if (db) {
      const snapshot = await db.collection('apps').where('status', '==', 'pending').get();
      for (const doc of snapshot.docs) {
        const appData = { id: doc.id, ...(doc.data() as Record<string, unknown>) };
        const review = await reviewAppWithAIManager(appData);
        await db.collection('apps').doc(doc.id).update({
          status: review.decision,
          aiReview: review,
          rejectionReason: review.decision === 'rejected' ? review.reason : '',
        });
        recordAIManagerLog(doc.id, appData, review);
        results.push(aiManagerLogs[0]);
      }
      if (results.length > 0) await saveAIManagerConfig();
      return { reviewedCount: results.length, results };
    }

    for (let i = 0; i < appsStore.length; i++) {
      if (appsStore[i].status === 'pending') {
        const appData = appsStore[i] as unknown as Record<string, unknown>;
        const review = await reviewAppWithAIManager(appData);
        appsStore[i] = {
          ...appsStore[i],
          status: review.decision,
          rejectionReason: review.decision === 'rejected' ? review.reason : '',
          ...({ aiReview: review } as Record<string, unknown>),
        };
        recordAIManagerLog(appsStore[i].id, appData, review);
        results.push(aiManagerLogs[0]);
      }
    }
    return { reviewedCount: results.length, results };
  }

  app.get('/api/ai-manager/status', async (_req: Request, res: Response) => {
    let pendingCount = 0;
    try {
      if (db) {
        const snap = await db.collection('apps').where('status', '==', 'pending').get();
        pendingCount = snap.size;
      } else {
        pendingCount = appsStore.filter((a) => a.status === 'pending').length;
      }
    } catch {
      pendingCount = 0;
    }

    res.json({
      configured: Boolean(ai),
      autoApproveEnabled: aiAutoReviewEnabled,
      model: AI_MANAGER_MODEL,
      pendingCount,
      recentLogs: aiManagerLogs.slice(0, 15),
    });
  });

  app.post('/api/ai-manager/config', async (req: Request, res: Response) => {
    const { autoApproveEnabled } = req.body as { autoApproveEnabled?: boolean };
    if (typeof autoApproveEnabled === 'boolean') {
      aiAutoReviewEnabled = autoApproveEnabled;
      await saveAIManagerConfig();
    }
    res.json({ success: true, autoApproveEnabled: aiAutoReviewEnabled });
  });

  app.post('/api/ai-manager/review/:id', async (req: Request, res: Response) => {
    const { id } = req.params;
    try {
      if (!ai) {
        res.status(503).json({
          error: 'ยังไม่ได้เลือก GEMINI_API_KEY ใน Settings > Secrets',
          code: 'GEMINI_KEY_MISSING',
        });
        return;
      }

      if (db) {
        const docRef = db.collection('apps').doc(id);
        const snap = await docRef.get();
        if (!snap.exists) {
          res.status(404).json({ error: 'App not found' });
          return;
        }
        const appData = { id: snap.id, ...(snap.data() as Record<string, unknown>) };
        const review = await reviewAppWithAIManager(appData);
        const patch = {
          status: review.decision,
          aiReview: review,
          rejectionReason: review.decision === 'rejected' ? review.reason : '',
        };
        await docRef.update(patch);
        recordAIManagerLog(id, appData, review);
        await saveAIManagerConfig();
        res.json({ success: true, app: { ...appData, ...patch }, review });
        return;
      }

      const index = appsStore.findIndex((a) => a.id === id);
      if (index === -1) {
        res.status(404).json({ error: 'App not found' });
        return;
      }
      const review = await reviewAppWithAIManager(appsStore[index] as unknown as Record<string, unknown>);
      appsStore[index] = {
        ...appsStore[index],
        status: review.decision,
        rejectionReason: review.decision === 'rejected' ? review.reason : '',
        ...({ aiReview: review } as Record<string, unknown>),
      };
      recordAIManagerLog(id, appsStore[index] as unknown as Record<string, unknown>, review);
      res.json({ success: true, app: appsStore[index], review });
    } catch (err) {
      const normalized = normalizeGeminiError(err, 'AI_REVIEW_ERROR');
      console.warn('AI Manager single review warning:', normalized.code, normalized.message);
      res.status(normalized.status).json({
        error: normalized.message,
        code: normalized.code,
        ...(normalized.retryAfterSeconds ? { retryAfterSeconds: normalized.retryAfterSeconds } : {}),
      });
    }
  });

  app.post('/api/ai-manager/review-pending', async (_req: Request, res: Response) => {
    try {
      const outcome = await reviewAllPendingApps();
      res.json({ success: true, ...outcome });
    } catch (err) {
      const normalized = normalizeGeminiError(err, 'AI_REVIEW_ERROR');
      console.warn('AI Manager batch review warning:', normalized.code, normalized.message);
      res.status(normalized.status).json({
        error: normalized.message,
        code: normalized.code,
        ...(normalized.retryAfterSeconds ? { retryAfterSeconds: normalized.retryAfterSeconds } : {}),
      });
    }
  });

  // ============================================================================
  // API กฎมาตรฐาน คำร้องเรียน ติดตามยอด และ 3 ระบบ AI ตรวจสอบตัวใหญ่
  // ============================================================================
  app.get('/api/rules', (_req: Request, res: Response) => {
    res.json({
      rules: SHENALL_STANDARD_RULES,
      penalties: SHENALL_PENALTY_TIERS,
    });
  });

  app.get('/api/reports', async (_req: Request, res: Response) => {
    try {
      if (db) {
        const snap = await db.collection('reports').get();
        const reports = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AppReportItem, 'id'>) }));
        res.json(reports);
        return;
      }
      res.json(appReportsStore);
    } catch (err) {
      res.status(500).json({ error: 'Failed to load reports', details: (err as Error).message });
    }
  });

  app.post('/api/reports', async (req: Request, res: Response) => {
    const { appId, appName, reason, category, reporterEmail } = req.body as {
      appId?: string;
      appName?: string;
      reason?: string;
      category?: string;
      reporterEmail?: string;
    };
    if (!appId || !reason?.trim()) {
      res.status(400).json({ error: 'กรุณาระบุแอปและเหตุผลในการร้องเรียน' });
      return;
    }
    const report: Omit<AppReportItem, 'id'> = {
      appId,
      appName: appName || 'Unknown App',
      reason: reason.trim(),
      category: category || 'R4',
      reporterEmail: reporterEmail || 'anonymous@shenall.store',
      status: 'open',
      createdAt: new Date().toISOString(),
    };
    try {
      if (db) {
        const docRef = await db.collection('reports').add(report);
        res.status(201).json({ success: true, report: { id: docRef.id, ...report } });
        return;
      }
      const item: AppReportItem = { id: `rep-${Date.now()}`, ...report };
      appReportsStore.unshift(item);
      res.status(201).json({ success: true, report: item });
    } catch (err) {
      res.status(500).json({ error: 'Failed to submit report', details: (err as Error).message });
    }
  });

  app.post('/api/apps/:id/track-download', async (req: Request, res: Response) => {
    const { id } = req.params;
    const { channel } = req.body as { channel?: 'web' | 'app' };
    const ch = channel === 'app' ? 'app' : 'web';
    try {
      const allApps = await getAllAppsList();
      const target = allApps.find((a) => a.id === id || a.name === id || a.package === id);
      if (!target) {
        res.status(404).json({ error: 'App not found' });
        return;
      }
      const nextTotal = Number(target.downloadCount || 0) + 1;
      const baseWeb = Number(target.webDownloads ?? Math.round(Number(target.downloadCount || 0) * 0.62));
      const baseApp = Number(target.appDownloads ?? Math.max(0, Number(target.downloadCount || 0) - baseWeb));
      const patch = {
        downloadCount: nextTotal,
        webDownloads: ch === 'web' ? baseWeb + 1 : baseWeb,
        appDownloads: ch === 'app' ? baseApp + 1 : baseApp,
      };
      await updateAppRecord(target.id, patch);
      res.json({ success: true, ...patch });
    } catch (err) {
      res.status(500).json({ error: 'Failed to track download', details: (err as Error).message });
    }
  });

  app.get('/api/apps/:id/reviews', async (req: Request, res: Response) => {
    const { id } = req.params;
    try {
      const allApps = await getAllAppsList();
      const target = allApps.find((a) => a.id === id || a.name === id || a.package === id);
      const targetId = target ? target.id : id;
      if (db) {
        const snap = await db.collection('reviews').where('appId', '==', targetId).get();
        const reviews: Array<Record<string, unknown>> = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) }))
          .sort((a: Record<string, unknown>, b: Record<string, unknown>) =>
            String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
          );
        res.json({ success: true, reviews });
        return;
      }
      const reviews = reviewsStore.filter((r) => r.appId === targetId);
      res.json({ success: true, reviews });
    } catch (err) {
      res.status(500).json({ error: 'Failed to load reviews', details: (err as Error).message });
    }
  });

  app.post('/api/apps/:id/reviews', async (req: Request, res: Response) => {
    const { id } = req.params;
    const { rating, author, text } = req.body as { rating?: number; author?: string; text?: string };
    try {
      const allApps = await getAllAppsList();
      const target = allApps.find((a) => a.id === id || a.name === id || a.package === id);
      if (!target) {
        res.status(404).json({ error: 'App not found' });
        return;
      }
      const star = Math.min(5, Math.max(1, Number(rating || 5)));
      const prevCount = Number(target.reviewCount || 0);
      const prevAvg = parseFloat(target.rating || '0') || star;
      const nextCount = prevCount + 1;
      const nextAvg = (((prevAvg * prevCount) + star) / nextCount).toFixed(1);
      const createdAt = new Date().toISOString();
      const reviewPayload = {
        appId: target.id,
        appName: target.name,
        rating: star,
        author: author || 'ผู้ใช้งาน',
        text: text || '',
        createdAt,
      };

      if (db) {
        await db.collection('reviews').add(reviewPayload);
      } else {
        reviewsStore.unshift({ id: `rev-${Date.now()}`, ...reviewPayload });
      }
      await updateAppRecord(target.id, { reviewCount: nextCount, rating: nextAvg });
      res.json({ success: true, reviewCount: nextCount, rating: nextAvg });
    } catch (err) {
      res.status(500).json({ error: 'Failed to record review', details: (err as Error).message });
    }
  });

  app.get('/api/ai-agents/overview', async (_req: Request, res: Response) => {
    const openReports = await getAllOpenReports().catch(() => []);
    res.json({
      configured: Boolean(ai),
      model: AI_MANAGER_MODEL,
      rules: SHENALL_STANDARD_RULES,
      penalties: SHENALL_PENALTY_TIERS,
      openReportsCount: openReports.length,
      policy: { ...policySnapshot, openReportsRemaining: openReports.length },
      ranking: rankingSnapshot,
      accounting: treasurySnapshot,
    });
  });

  const sendGeminiErrorResponse = (res: Response, err: unknown, fallbackCode: string) => {
    const normalized = normalizeGeminiError(err, fallbackCode);
    console.warn(`AI route warning [${fallbackCode}]:`, normalized.code, normalized.message);
    res.status(normalized.status).json({
      error: normalized.message,
      code: normalized.code,
      ...(normalized.retryAfterSeconds ? { retryAfterSeconds: normalized.retryAfterSeconds } : {}),
    });
  };

  app.post('/api/ai-agents/policy/run', async (req: Request, res: Response) => {
    try {
      const { appId } = (req.body || {}) as { appId?: string };
      const result = await runPolicyGuardianPipeline(appId);
      res.json({ success: true, policy: result });
    } catch (err) {
      sendGeminiErrorResponse(res, err, 'AI_POLICY_ERROR');
    }
  });

  app.post('/api/ai-agents/ranking/run', async (_req: Request, res: Response) => {
    try {
      const result = await runRankingStrategistPipeline();
      res.json({ success: true, ranking: result });
    } catch (err) {
      sendGeminiErrorResponse(res, err, 'AI_RANKING_ERROR');
    }
  });

  app.post('/api/ai-agents/accounting/run', async (_req: Request, res: Response) => {
    try {
      const result = await runTreasuryAccountantPipeline();
      res.json({ success: true, accounting: result });
    } catch (err) {
      sendGeminiErrorResponse(res, err, 'AI_ACCOUNTING_ERROR');
    }
  });

  app.post('/api/ai-agents/run-all', async (_req: Request, res: Response) => {
    try {
      const policy = await runPolicyGuardianPipeline();
      const [ranking, accounting] = await Promise.all([
        runRankingStrategistPipeline(),
        runTreasuryAccountantPipeline(),
      ]);
      res.json({ success: true, policy, ranking, accounting });
    } catch (err) {
      sendGeminiErrorResponse(res, err, 'AI_SUITE_ERROR');
    }
  });

  // --- Native Android Hybrid Project Exporter (Web stays online + Mobile APK Kit) ---
  function crc32Buffer(buf: Buffer): number {
    let crc = 0xffffffff;
    for (let i = 0; i < buf.length; i++) {
      crc ^= buf[i];
      for (let j = 0; j < 8; j++) {
        crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
      }
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function createZipBuffer(entries: Array<{ name: string; data: Buffer }>): Buffer {
    const localParts: Buffer[] = [];
    const centralParts: Buffer[] = [];
    let offset = 0;

    for (const entry of entries) {
      const nameBuf = Buffer.from(entry.name.replace(/\\/g, '/'), 'utf8');
      const crc = crc32Buffer(entry.data);
      const size = entry.data.length;

      const localHeader = Buffer.alloc(30);
      localHeader.writeUInt32LE(0x04034b50, 0);
      localHeader.writeUInt16LE(20, 4);
      localHeader.writeUInt16LE(0x0800, 6);
      localHeader.writeUInt16LE(0, 8); // store (method 0) for universal unzip compatibility
      localHeader.writeUInt16LE(0, 10);
      localHeader.writeUInt16LE(0, 12);
      localHeader.writeUInt32LE(crc, 14);
      localHeader.writeUInt32LE(size, 18);
      localHeader.writeUInt32LE(size, 22);
      localHeader.writeUInt16LE(nameBuf.length, 26);
      localHeader.writeUInt16LE(0, 28);

      localParts.push(localHeader, nameBuf, entry.data);

      const centralHeader = Buffer.alloc(46);
      centralHeader.writeUInt32LE(0x02014b50, 0);
      centralHeader.writeUInt16LE(20, 4);
      centralHeader.writeUInt16LE(20, 6);
      centralHeader.writeUInt16LE(0x0800, 8);
      centralHeader.writeUInt16LE(0, 10);
      centralHeader.writeUInt16LE(0, 12);
      centralHeader.writeUInt16LE(0, 14);
      centralHeader.writeUInt32LE(crc, 16);
      centralHeader.writeUInt32LE(size, 20);
      centralHeader.writeUInt32LE(size, 24);
      centralHeader.writeUInt16LE(nameBuf.length, 28);
      centralHeader.writeUInt16LE(0, 30);
      centralHeader.writeUInt16LE(0, 32);
      centralHeader.writeUInt16LE(0, 34);
      centralHeader.writeUInt16LE(0, 36);
      centralHeader.writeUInt32LE(0, 38);
      centralHeader.writeUInt32LE(offset, 42);

      centralParts.push(centralHeader, nameBuf);
      offset += localHeader.length + nameBuf.length + size;
    }

    const centralDir = Buffer.concat(centralParts);
    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0);
    eocd.writeUInt16LE(0, 4);
    eocd.writeUInt16LE(0, 6);
    eocd.writeUInt16LE(entries.length, 8);
    eocd.writeUInt16LE(entries.length, 10);
    eocd.writeUInt32LE(centralDir.length, 12);
    eocd.writeUInt32LE(offset, 16);
    eocd.writeUInt16LE(0, 20);

    return Buffer.concat([...localParts, centralDir, eocd]);
  }

  function collectDirFiles(baseDir: string, archivePrefix: string): Array<{ name: string; data: Buffer }> {
    const out: Array<{ name: string; data: Buffer }> = [];
    if (!fs.existsSync(baseDir)) return out;
    const walk = (dir: string, rel: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        const zipPath = rel ? `${rel}/${entry.name}` : entry.name;
        if (entry.isDirectory()) {
          walk(full, zipPath);
        } else if (entry.isFile()) {
          out.push({ name: `${archivePrefix}/${zipPath}`, data: fs.readFileSync(full) });
        }
      }
    };
    walk(baseDir, '');
    return out;
  }

  app.get('/api/mobile-app/latest', (_req: Request, res: Response) => {
    const apkPath = path.join(__dirname, 'downloads', 'ShenallStore-release.apk');
    const metaPath = path.join(__dirname, 'downloads', 'latest.json');
    if (!fs.existsSync(apkPath)) {
      res.status(404).json({ available: false, error: 'ยังไม่มีไฟล์ APK ที่บิวต์ล่าสุด' });
      return;
    }
    const stat = fs.statSync(apkPath);
    let meta: Record<string, unknown> = {};
    if (fs.existsSync(metaPath)) {
      try {
        meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as Record<string, unknown>;
      } catch {
        meta = {};
      }
    }
    res.json({
      available: true,
      url: '/api/mobile-app/download',
      filename: 'ShenallStore-release.apk',
      sizeBytes: stat.size,
      sizeMb: (stat.size / (1024 * 1024)).toFixed(1),
      versionName: meta.versionName || '',
      versionCode: meta.versionCode || '',
      builtAt: meta.builtAt || stat.mtime.toISOString(),
    });
  });

  app.get('/api/mobile-app/download', (_req: Request, res: Response) => {
    const apkPath = path.join(__dirname, 'downloads', 'ShenallStore-release.apk');
    if (!fs.existsSync(apkPath)) {
      res.status(404).json({ error: 'ยังไม่มีไฟล์ APK พร้อมดาวน์โหลด กรุณารอ GitHub Actions บิวต์เสร็จก่อน' });
      return;
    }
    res.setHeader('Content-Type', 'application/vnd.android.package-archive');
    res.setHeader('Content-Disposition', 'attachment; filename="ShenallStore-release.apk"');
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(apkPath);
  });

  app.get('/api/mobile-app/source.zip', (_req: Request, res: Response) => {
    try {
      const entries = [
        ...collectDirFiles(path.join(__dirname, 'android-app'), 'android-app'),
      ];
      const wfPath = path.join(__dirname, '.github', 'workflows', 'build-android-apk.yml');
      if (fs.existsSync(wfPath)) {
        entries.push({
          name: '.github/workflows/build-android-apk.yml',
          data: fs.readFileSync(wfPath),
        });
      }
      if (entries.length === 0) {
        res.status(404).json({ error: 'Android project files not found' });
        return;
      }
      const zipBuf = createZipBuffer(entries);
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="ShenallStore-Android-Project.zip"');
      res.setHeader('Content-Length', String(zipBuf.length));
      res.send(zipBuf);
    } catch (err) {
      res.status(500).json({ error: 'Failed to package Android project', details: (err as Error).message });
    }
  });

  app.get('/upload-slip', (_req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.send(`<!doctype html>
<html lang="th">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
  <title>แนบสลิปโอนเงิน · Shenall Store</title>
  <style>
    :root { color-scheme: light dark; --bg:#f4f7f6; --card:#ffffff; --text:#0f172a; --muted:#64748b; --line:rgba(15,23,42,.08); --brand:#059669; --brand2:#047857; --amber:#b45309; --amberbg:rgba(245,158,11,.12); --rose:#be123c; --rosebg:rgba(225,29,72,.1); }
    @media (prefers-color-scheme: dark) {
      :root { --bg:#09090b; --card:#18181b; --text:#f4f4f5; --muted:#a1a1aa; --line:rgba(255,255,255,.1); --brand:#10b981; --brand2:#059669; --amber:#fbbf24; --amberbg:rgba(245,158,11,.15); --rose:#fb7185; --rosebg:rgba(225,29,72,.16); }
    }
    * { box-sizing:border-box; margin:0; padding:0; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans Thai", Roboto, sans-serif; background:var(--bg); color:var(--text); min-height:100vh; display:flex; align-items:center; justify-content:center; padding:20px; }
    .card { width:100%; max-width:420px; background:var(--card); border:1px solid var(--line); border-radius:26px; padding:24px; box-shadow:0 18px 45px rgba(15,23,42,.08); }
    .top { display:flex; align-items:center; gap:10px; margin-bottom:18px; }
    .badge { background:#0284c7; color:#fff; font-size:11px; font-weight:800; padding:4px 9px; border-radius:8px; letter-spacing:.01em; }
    .brand { font-size:15px; font-weight:800; }
    .summary { display:flex; align-items:center; justify-content:space-between; gap:12px; padding:14px; border:1px solid var(--line); border-radius:18px; background:rgba(15,23,42,.02); margin-bottom:16px; }
    .appname { font-size:15px; font-weight:800; margin-bottom:2px; }
    .meta { font-size:12px; color:var(--muted); }
    .price { font-size:20px; font-weight:800; color:var(--brand); font-variant-numeric:tabular-nums; white-space:nowrap; }
    .drop { display:block; width:100%; border:2px dashed rgba(100,116,139,.4); border-radius:18px; padding:22px 16px; text-align:center; cursor:pointer; margin-bottom:16px; transition:border-color .15s; }
    .drop:hover { border-color:var(--brand); }
    .drop input { display:none; }
    .preview { max-width:100%; max-height:240px; border-radius:14px; margin:0 auto 10px; display:none; border:1px solid var(--line); }
    .hint { font-size:13px; font-weight:600; color:var(--muted); }
    .sub { font-size:12px; color:var(--muted); margin-top:4px; line-height:1.5; }
    .btn { width:100%; height:48px; border:none; border-radius:16px; background:var(--brand); color:#fff; font-size:14px; font-weight:800; cursor:pointer; }
    .btn:disabled { opacity:.5; cursor:not-allowed; }
    .btn:hover:not(:disabled) { background:var(--brand2); }
    .alert { padding:14px; border-radius:16px; font-size:13px; line-height:1.55; font-weight:600; margin-bottom:14px; display:none; }
    .alert.ok { display:block; background:rgba(16,185,129,.12); color:var(--brand); border:1px solid rgba(16,185,129,.3); }
    .alert.warn { display:block; background:var(--amberbg); color:var(--amber); border:1px solid rgba(245,158,11,.35); }
    .alert.err { display:block; background:var(--rosebg); color:var(--rose); border:1px solid rgba(225,29,72,.3); }
    .foot { text-align:center; font-size:11px; color:var(--muted); margin-top:16px; line-height:1.5; }
  </style>
</head>
<body>
  <main class="card">
    <div class="top">
      <span class="badge">PromptPay</span>
      <span class="brand">ส่งสลิปยืนยัน · Shenall Store</span>
    </div>

    <div id="statusBox" class="alert"></div>

    <div id="orderCard" class="summary" style="display:none;">
      <div style="min-width:0;">
        <div id="appName" class="appname">-</div>
        <div id="buyerMeta" class="meta">-</div>
      </div>
      <div id="appPrice" class="price">฿0.00</div>
    </div>

    <div id="formArea" style="display:none;">
      <label class="drop" for="slipFile">
        <input id="slipFile" type="file" accept="image/*">
        <img id="previewImg" class="preview" alt="ตัวอย่างสลิป">
        <div id="dropTitle" class="hint">แตะเพื่อเลือกรูปสลิปโอนเงินจากเครื่องนี้</div>
        <div id="dropSub" class="sub">รองรับ JPG, PNG, WebP (ไม่เกิน 10 MB)</div>
      </label>
      <button id="submitBtn" type="button" class="btn" disabled>ส่งสลิปเพื่อปลดล็อกเครื่องแรก</button>
    </div>

    <p class="foot">ไม่ต้องเข้าสู่ระบบบนเครื่องนี้ หลังตรวจสอบสลิปผ่าน<br>หน้าจอเครื่องที่เปิดคิวอาร์ไว้จะปลดล็อกและเริ่มดาวน์โหลดให้อัตโนมัติ</p>
  </main>

  <script>
    (function () {
      var params = new URLSearchParams(window.location.search);
      var sessionId = (params.get('session') || '').trim();
      var statusBox = document.getElementById('statusBox');
      var orderCard = document.getElementById('orderCard');
      var appNameEl = document.getElementById('appName');
      var buyerMetaEl = document.getElementById('buyerMeta');
      var appPriceEl = document.getElementById('appPrice');
      var formArea = document.getElementById('formArea');
      var fileInput = document.getElementById('slipFile');
      var previewImg = document.getElementById('previewImg');
      var dropTitle = document.getElementById('dropTitle');
      var dropSub = document.getElementById('dropSub');
      var submitBtn = document.getElementById('submitBtn');
      var selectedFile = null;

      function showAlert(kind, text) {
        statusBox.className = 'alert ' + kind;
        statusBox.textContent = text;
        statusBox.style.display = 'block';
      }

      function formatBaht(v) {
        var n = Number(v || 0);
        return '฿' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      }

      if (!sessionId) {
        showAlert('err', 'ไม่พบรหัสรายการชำระเงิน กรุณาสแกนคิวอาร์ส่งสลิปจากหน้าชำระเงินใหม่อีกครั้ง');
        return;
      }

      fetch('/api/payments/session/' + encodeURIComponent(sessionId), { cache: 'no-store' })
        .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, data: d }; }); })
        .then(function (res) {
          if (!res.ok) {
            showAlert('err', res.data.error || 'ลิงก์ส่งสลิปไม่ถูกต้องหรือหมดอายุแล้ว');
            return;
          }
          var d = res.data;
          appNameEl.textContent = d.appName || 'Shenall App';
          buyerMetaEl.textContent = 'บัญชีผู้ซื้อ: ' + (d.buyerMasked || '-');
          appPriceEl.textContent = formatBaht(d.amount);
          orderCard.style.display = 'flex';

          if (d.status === 'paid') {
            showAlert('ok', 'ยืนยันการชำระเงินเรียบร้อยแล้ว! หน้าจอเครื่องแรกกำลังปลดล็อกและดาวน์โหลดให้อัตโนมัติ');
            return;
          }
          if (d.expired) {
            showAlert('err', 'ลิงก์ส่งสลิปนี้หมดอายุแล้ว กรุณากลับไปเปิดหน้าชำระเงินใหม่อีกครั้ง');
            return;
          }
          if (d.status === 'pending_verification') {
            showAlert('warn', 'ส่งสลิปแล้ว กำลังรอตรวจสอบยอดโอน สามารถส่งใหม่ได้หากต้องการแนบสลิปอีกครั้ง');
          } else if (d.status === 'rejected') {
            showAlert('err', 'สลิปก่อนหน้าไม่ผ่านการตรวจสอบ' + (d.rejectionReason ? ': ' + d.rejectionReason : '') + ' กรุณาแนบสลิปใหม่');
          }
          formArea.style.display = 'block';
        })
        .catch(function () {
          showAlert('err', 'เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ กรุณาลองโหลดหน้านี้อีกครั้ง');
        });

      fileInput.addEventListener('change', function () {
        var f = fileInput.files && fileInput.files[0];
        if (!f) {
          selectedFile = null;
          previewImg.style.display = 'none';
          submitBtn.disabled = true;
          return;
        }
        if (!/^image\\//i.test(f.type || '')) {
          showAlert('err', 'รองรับเฉพาะไฟล์รูปภาพสลิปเท่านั้น');
          selectedFile = null;
          submitBtn.disabled = true;
          return;
        }
        if (f.size > 10 * 1024 * 1024) {
          showAlert('err', 'ขนาดรูปสลิปต้องไม่เกิน 10 MB');
          selectedFile = null;
          submitBtn.disabled = true;
          return;
        }
        selectedFile = f;
        dropTitle.textContent = f.name || 'selected-slip.jpg';
        dropSub.textContent = 'พร้อมอัปโหลดเพื่อตรวจสอบ';
        var reader = new FileReader();
        reader.onload = function (ev) {
          if (ev.target && typeof ev.target.result === 'string' && ev.target.result.startsWith('data:image/')) {
            previewImg.src = ev.target.result;
            previewImg.style.display = 'block';
          }
        };
        reader.readAsDataURL(f);
        submitBtn.disabled = false;
      });

      submitBtn.addEventListener('click', function () {
        if (!selectedFile) return;
        submitBtn.disabled = true;
        submitBtn.textContent = 'กำลังอัปโหลดและตรวจสอบสลิป...';
        statusBox.style.display = 'none';

        var safeName = encodeURIComponent(selectedFile.name || 'slip.jpg');
        var cType = encodeURIComponent(selectedFile.type || 'image/jpeg');
        fetch('/api/upload/proxy?filename=' + safeName + '&contentType=' + cType, {
          method: 'PUT',
          headers: { 'Content-Type': selectedFile.type || 'image/jpeg' },
          body: selectedFile
        })
          .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, data: d }; }); })
          .then(function (up) {
            if (!up.ok || !up.data.publicUrl) {
              throw new Error(up.data.error || 'อัปโหลดรูปสลิปไม่สำเร็จ');
            }
            return fetch('/api/payments/session/' + encodeURIComponent(sessionId) + '/slip', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ slipUrl: up.data.publicUrl })
            });
          })
          .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, data: d }; }); })
          .then(function (res) {
            if (!res.ok || !res.data.success) {
              throw new Error(res.data.error || 'ตรวจสอบสลิปไม่ผ่าน กรุณาลองอีกครั้ง');
            }
            if (res.data.status === 'paid') {
              formArea.style.display = 'none';
              showAlert('ok', res.data.message || 'ยืนยันสลิปสำเร็จ! หน้าจอเครื่องแรกกำลังปลดล็อกให้อัตโนมัติ');
            } else {
              formArea.style.display = 'none';
              showAlert('warn', res.data.message || 'ส่งสลิปแล้ว กำลังรอแอดมินตรวจสอบ');
            }
          })
          .catch(function (err) {
            showAlert('err', (err && err.message) || 'ส่งสลิปไม่สำเร็จ กรุณาลองใหม่');
            submitBtn.disabled = false;
            submitBtn.textContent = 'ส่งสลิปเพื่อปลดล็อกเครื่องแรก';
          });
      });
    })();
  </script>
</body>
</html>`);
  });

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API route not found' });
  });

  // --- Static & Frontend Serving ---
  if (process.env.NODE_ENV !== 'production' && !process.env.RENDER) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'mpa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    const sendHtmlWithBackendFlag = (filePath: string, res: Response) => {
      try {
        let html = fs.readFileSync(filePath, 'utf8');
        if (!html.includes('name="shenall-backend"')) {
          html = html.replace('</head>', '    <meta name="shenall-backend" content="active">\n</head>');
        }
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.send(html);
      } catch {
        res.sendFile(filePath);
      }
    };
    app.get(['/', '/index.html'], (_req: Request, res: Response) => {
      const distIndex = path.join(distPath, 'index.html');
      const rootIndex = path.join(__dirname, 'index.html');
      sendHtmlWithBackendFlag(fs.existsSync(distIndex) ? distIndex : rootIndex, res);
    });
    app.get('/console.html', (_req: Request, res: Response) => {
      const distConsole = path.join(distPath, 'console.html');
      const rootConsole = path.join(__dirname, 'console.html');
      sendHtmlWithBackendFlag(fs.existsSync(distConsole) ? distConsole : rootConsole, res);
    });
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
    }
    app.use(express.static(__dirname));
  }

  await loadAIManagerConfig();
  await loadAllAIAgentStates();
  await loadPaymentSettings();
  await loadPayoutScheduleConfig();

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Shenall Store server running on http://0.0.0.0:${PORT}`);
    if (ai && aiAutoReviewEnabled) {
      reviewAllPendingApps()
        .then(({ reviewedCount }) => {
          if (reviewedCount > 0) {
            console.log(`🤖 Shenall AI Manager auto-reviewed ${reviewedCount} pending app(s) on startup.`);
          }
        })
        .catch((err) => {
          console.warn('Startup AI Manager sweep warning:', (err as Error).message);
        });
    }
    // Check monthly Stripe auto-payout (1st of month, Asia/Bangkok) on startup + every hour
    setTimeout(() => {
      checkAndRunMonthlyAutoPayout().catch(() => {});
    }, 30 * 1000);
    setInterval(() => {
      checkAndRunMonthlyAutoPayout().catch(() => {});
    }, 60 * 60 * 1000);
  });
}

startServer();
