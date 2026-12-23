import React from 'react';
import {
  Bot,
  Check,
  CheckCheck,
  Clock,
  FileText,
  Mic,
  ShoppingCart,
  Smartphone,
  Sparkles,
  UserCheck,
  AlertCircle,
} from 'lucide-react';
import type { CatalogProduct, ChatMessage } from '../../types/novera';
import { formatCurrency, formatTimeShort, formatUsd } from '../../utils/format';

interface MessageBubbleProps {
  message: ChatMessage;
  catalog: CatalogProduct[];
}

export const MessageBubble: React.FC<MessageBubbleProps> = ({ message, catalog }) => {
  const isCustomer = message.senderType === 'customer';
  const isAi = message.senderType === 'ai';
  const isMobileEcho = message.source === 'mobile_app_echo';

  const statusIcon =
    message.deliveryStatus === 'read' ? (
      <CheckCheck className="w-3.5 h-3.5 text-sky-500" />
    ) : message.deliveryStatus === 'delivered' ? (
      <CheckCheck className="w-3.5 h-3.5 text-slate-400" />
    ) : message.deliveryStatus === 'sent' ? (
      <Check className="w-3.5 h-3.5 text-slate-400" />
    ) : message.deliveryStatus === 'failed' ? (
      <AlertCircle className="w-3.5 h-3.5 text-rose-500" />
    ) : (
      <Clock className="w-3 h-3 text-slate-400" />
    );

  const attachedProducts = (message.productIds ?? [])
    .map((id) => catalog.find((p) => p.retailerId === id))
    .filter((p): p is CatalogProduct => Boolean(p));

  const bubbleClass = isCustomer
    ? 'bg-white border border-slate-200/80 text-slate-800 rounded-tl-sm'
    : isAi
    ? 'bg-wa-ai border border-wa-aiBorder text-slate-800 rounded-tr-sm'
    : 'bg-wa-out border border-wa-outBorder text-slate-900 rounded-tr-sm';

  return (
    <div className={`flex ${isCustomer ? 'justify-start' : 'justify-end'}`}>
      <div className={`max-w-[78%] rounded-2xl px-3.5 py-2.5 shadow-sm ${bubbleClass}`}>
        {/* Sender Differentiation Header */}
        <div className="flex items-center justify-between gap-3 mb-1">
          <div className="flex items-center gap-1.5 text-[10px] font-semibold">
            {isCustomer ? (
              <span className="text-slate-500">{message.senderName}</span>
            ) : isAi ? (
              <span className="inline-flex items-center gap-1 text-novera-violet">
                <Bot className="w-3 h-3" />
                novera AI
                {message.aiModel ? <span className="font-mono font-normal text-slate-500">· {message.aiModel}</span> : null}
              </span>
            ) : isMobileEcho ? (
              <span className="inline-flex items-center gap-1 text-amber-800 bg-amber-100/80 px-1.5 py-0.5 rounded">
                <Smartphone className="w-3 h-3" />
                Mobile App Echo
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-emerald-800">
                <UserCheck className="w-3 h-3" />
                {message.senderName}
              </span>
            )}
            {message.detectedLanguage ? (
              <span className="uppercase text-[9px] px-1 py-0.2 rounded bg-black/5 text-slate-500">
                {message.detectedLanguage}
              </span>
            ) : null}
          </div>
          {message.type === 'template' && (
            <span className="text-[9px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700">
              Template · {message.pricingCategory}
            </span>
          )}
        </div>

        {/* Audio Message */}
        {message.type === 'audio' && (
          <div className="mb-1.5 flex items-center gap-2.5 rounded-xl bg-slate-50 border border-slate-200 px-3 py-2">
            <div className="h-7 w-7 rounded-full novera-gradient text-white flex items-center justify-center shrink-0">
              <Mic className="w-3.5 h-3.5" />
            </div>
            <div className="flex-1 flex items-center gap-0.5 h-5">
              {[8, 14, 10, 18, 12, 16, 9, 15, 20, 11, 14, 8, 13, 17, 10, 7].map((h, idx) => (
                <span key={idx} style={{ height: `${h}px` }} className="w-1 rounded-full bg-novera-indigo/60" />
              ))}
            </div>
            <span className="text-[10px] font-mono text-slate-500">{message.audioDuration ?? '0:15'}</span>
          </div>
        )}

        {/* Document Attachment */}
        {message.type === 'document' && (
          <div className="mb-1.5 flex items-center gap-2.5 rounded-xl bg-slate-50 border border-slate-200 px-3 py-2">
            <FileText className="w-5 h-5 text-rose-500 shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-800 truncate">{message.mediaLabel ?? 'Document.pdf'}</div>
              <div className="text-[10px] text-slate-500">PDF attachment · Verified via Cloudinary</div>
            </div>
          </div>
        )}

        {/* Order / Cart Payload */}
        {message.type === 'order' && message.orderItems && (
          <div className="mb-1.5 rounded-xl bg-emerald-50/70 border border-emerald-200 p-2.5 space-y-1.5">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-800">
              <ShoppingCart className="w-3.5 h-3.5" />
              WhatsApp Catalog Cart Payload
            </div>
            {message.orderItems.map((item) => (
              <div key={item.retailerId} className="flex items-center justify-between gap-3 text-xs text-slate-800">
                <span>
                  <span className="font-semibold">{item.quantity}×</span> {item.name}
                </span>
                <span className="font-bold tabular-nums">
                  {formatCurrency(item.quantity * item.unitPrice, item.currency)}
                </span>
              </div>
            ))}
          </div>
        )}

        {/* Message Body */}
        <p className="text-[13px] leading-relaxed whitespace-pre-wrap">{message.body}</p>

        {/* Native Meta Catalog Single/Multi-Product Card */}
        {attachedProducts.length > 0 && (
          <div className="mt-2.5 space-y-2">
            <div className="flex items-center justify-between text-[10px] font-semibold text-novera-indigo uppercase tracking-wide">
              <span className="inline-flex items-center gap-1">
                <Sparkles className="w-3 h-3" />
                Meta Catalog {attachedProducts.length === 1 ? 'Single-Product' : `Multi-Product (${attachedProducts.length})`}
              </span>
              <span className="font-mono text-slate-500">
                {message.productDeliveryMode === 'two_message_detailed' ? '2-msg mode' : '1-msg interactive'}
              </span>
            </div>
            <div className={`grid gap-2 ${attachedProducts.length > 1 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'}`}>
              {attachedProducts.map((p) => (
                <div key={p.retailerId} className="rounded-xl bg-white border border-slate-200 overflow-hidden flex gap-2.5 p-2">
                  <img src={p.imageUrl} alt={p.name} className="w-14 h-14 rounded-lg object-cover shrink-0 border border-slate-100" />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-slate-900 line-clamp-1">{p.name}</div>
                    <div className="text-[11px] font-bold text-slate-800 tabular-nums">
                      {formatCurrency(p.priceAmount, p.currency)}
                    </div>
                    <div className="text-[10px] text-emerald-700 capitalize">{p.availability} · Meta Catalog</div>
                  </div>
                </div>
              ))}
            </div>
            {message.followUpQuestion && (
              <div className="text-xs font-medium text-novera-indigo pt-0.5">{message.followUpQuestion}</div>
            )}
          </div>
        )}

        {/* Interactive Reply Buttons */}
        {message.interactiveButtons && message.interactiveButtons.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {message.interactiveButtons.map((btn) => (
              <span
                key={btn}
                className="rounded-lg bg-white border border-novera-aiBorder px-2.5 py-1 text-[11px] font-semibold text-novera-indigo"
              >
                {btn}
              </span>
            ))}
          </div>
        )}

        {/* Footer Meta: Timestamp, Delivery Ticks, Metering */}
        <div className="mt-1.5 flex items-center justify-end gap-2 text-[10px] text-slate-500">
          {!isCustomer && (
            <span className="font-mono text-[9px] text-slate-400">
              {message.isBillable ? `billable:${message.pricingCategory}` : message.pricingCategory === 'service' ? 'service:quota' : 'non-billable'}
              {message.estimatedCostUsd ? ` · ${formatUsd(message.estimatedCostUsd)}` : ''}
            </span>
          )}
          <span className="tabular-nums">{formatTimeShort(message.timestamp)}</span>
          {!isCustomer && statusIcon}
        </div>
      </div>
    </div>
  );
};
