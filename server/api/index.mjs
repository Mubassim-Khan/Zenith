// Vercel entry point: every path is sent here by vercel.json.
import { handle } from '../handler.mjs';

export const GET = handle;
export const POST = handle;
export const OPTIONS = handle;
