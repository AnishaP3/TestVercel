'use client';
import * as React from "react";

interface PrivacyPolicyProps {
  isOpen: boolean;
  onClose: () => void;
}

/* Privacy Policy */
export function PrivacyPolicy({ isOpen, onClose }: PrivacyPolicyProps) {
  if (!isOpen) return null;

  return (
	<div
	  className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
	>
	  <div
		className="bg-background text-foreground max-w-lg w-full max-h-[80vh] rounded-lg border p-6 shadow-lg flex flex-col"
		onClick={(e) => e.stopPropagation()}
	  >
		<div className="flex items-center justify-between border-b pb-3">
		  <h2 className="text-lg font-semibold">Privacy Policy</h2>
		  <button
			type="button"
			onClick={onClose}
			className="text-muted-foreground hover:text-foreground text-sm"
		  >
			✕
		  </button>
		</div>
		<div className="my-4 overflow-y-auto text-sm space-y-3 pr-2">
		  {/* Privacy Policy goes here */}
			
		</div>
	  </div>
	</div>
  );
}
