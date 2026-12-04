import { z } from 'zod';
import { validateCardNumber, validateCvv, validateExpiry } from './card';
import { validateAccountNumber, validateCheckNumber, validateRoutingNumber } from './check';
import { MAX_AMOUNT_CENTS } from './money';

export const PAYMENT_METHODS = ['card', 'check'] as const;
export const PAYMENT_STATUSES = ['approved', 'declined'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const LoginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Invalid email'),
  password: z.string().min(1, 'Password is required').max(128),
});
export type LoginInput = z.infer<typeof LoginSchema>;

const amountCents = z
  .number({ invalid_type_error: 'Amount is required' })
  .int('Amount must be in whole cents')
  .positive('Amount must be greater than 0')
  .max(MAX_AMOUNT_CENTS, 'Amount is too large');

const customer = {
  customerName: z
    .string()
    .trim()
    .min(2, 'Customer name is required')
    .max(80, 'Customer name is too long')
    .regex(/^[^\d<>]*$/, 'Customer name has invalid characters'),
  customerPhone: z
    .string()
    .trim()
    .regex(/^\+?[\d\s()-]{7,20}$/, 'Invalid phone number')
    .optional(),
};

const cardBase = z.object({
    method: z.literal('card'),
    amountCents,
    ...customer,
    cardholderName: z.string().trim().min(2, 'Cardholder name is required').max(80),
    cardNumber: z.string().trim().min(1, 'Card number is required'),
    expMonth: z.number().int().min(1, 'Invalid month').max(12, 'Invalid month'),
    expYear: z.number().int(),
    cvv: z.string().regex(/^\d{3,4}$/, 'Invalid CVV'),
});

function refineCard(v: z.infer<typeof cardBase>, ctx: z.RefinementCtx) {
    const num = validateCardNumber(v.cardNumber);
    if (!num.ok) {
      const messages = {
        format: 'Card number must contain digits only',
        brand: 'Unsupported card type',
        length: 'Card number has the wrong length',
        luhn: 'Card number is not valid',
      } as const;
      ctx.addIssue({ code: 'custom', path: ['cardNumber'], message: messages[num.error] });
    }
    const exp = validateExpiry(v.expMonth, v.expYear);
    if (!exp.ok) {
      const messages = {
        format: 'Invalid expiry date',
        expired: 'Card has expired',
        too_far: 'Expiry date is too far in the future',
      } as const;
      ctx.addIssue({ code: 'custom', path: ['expYear'], message: messages[exp.error] });
    }
    if (num.ok && !validateCvv(v.cvv, num.brand)) {
      ctx.addIssue({
        code: 'custom',
        path: ['cvv'],
        message: num.brand === 'amex' ? 'CVV must be 4 digits' : 'CVV must be 3 digits',
      });
    }
}

export const CardPaymentSchema = cardBase.superRefine(refineCard);

const checkBase = z.object({
    method: z.literal('check'),
    amountCents,
    ...customer,
    routingNumber: z.string().trim(),
    accountNumber: z.string().trim(),
    checkNumber: z.string().trim(),
});

function refineCheck(v: z.infer<typeof checkBase>, ctx: z.RefinementCtx) {
    if (!validateRoutingNumber(v.routingNumber))
      ctx.addIssue({ code: 'custom', path: ['routingNumber'], message: 'Invalid routing number' });
    if (!validateAccountNumber(v.accountNumber))
      ctx.addIssue({ code: 'custom', path: ['accountNumber'], message: 'Account number must be 4-17 digits' });
    if (!validateCheckNumber(v.checkNumber))
      ctx.addIssue({ code: 'custom', path: ['checkNumber'], message: 'Check number must be 1-6 digits' });
}

export const CheckPaymentSchema = checkBase.superRefine(refineCheck);

/** Discriminated by `method`, so the right fields are required for each type. */
export const CreatePaymentSchema = z
  .discriminatedUnion('method', [cardBase, checkBase])
  .superRefine((v, ctx) => (v.method === 'card' ? refineCard(v, ctx) : refineCheck(v, ctx)));
export type CardPaymentInput = z.infer<typeof cardBase>;
export type CheckPaymentInput = z.infer<typeof checkBase>;
export type CreatePaymentInput = CardPaymentInput | CheckPaymentInput;

/** What the API returns. Never contains a full card number or CVV. */
export interface Payment {
  id: string;
  method: PaymentMethod;
  status: PaymentStatus;
  amountCents: number;
  currency: 'USD';
  customerName: string;
  createdAt: string; // ISO
  cardBrand?: string;
  last4?: string;
  declineReason?: string;
  checkNumber?: string;
  routingLast4?: string;
  accountLast4?: string;
}

export const ReportQuerySchema = z.object({
  from: z.string().datetime({ offset: true }).optional(),
  to: z.string().datetime({ offset: true }).optional(),
  method: z.enum(PAYMENT_METHODS).optional(),
  status: z.enum(PAYMENT_STATUSES).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});
export type ReportQuery = z.infer<typeof ReportQuerySchema>;
