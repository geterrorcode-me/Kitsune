import React from "react";

type Props = {
  className?: string;
};

function GoogleIcon({ className }: Props) {
  return (
    <svg
      width="20px"
      height="20px"
      viewBox="0 0 48 48"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
    >
      <path
        fill="#FFC107"
        d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 30.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12 12 5.4 12 12c0 1.1-.2 2.2-.5 3.2l8.1 6.3c.9-2.3 1.4-4.9 1.4-7.5 0-11-9-20-21-20S3 13 3 24s9 20 21 20 20-9 20-20c0-1.3-.1-2.7-.4-3.9z"
      />
      <path
        fill="#FF3D00"
        d="m6.3 14.7 6.6 4.8C14.7 15.1 18.9 12 24 12c3.5 0 6.6 1.3 9 3.4l7-6.6C35.5 5.7 30.1 3 24 3 15.6 3 8.4 7.8 6.3 14.7z"
      />
      <path
        fill="#4CAF50"
        d="M24 45c5.2 0 9.6-1.6 12.8-4.4l-6.2-5.2C28.9 36.6 26.6 37 24 37c-6.2 0-11.4-4.3-12.9-10.1l-6.5 5C6.6 39.6 14.4 45 24 45z"
      />
      <path
        fill="#1976D2"
        d="M43.6 20.1H42V20H24v8h11.3c-1.6 4.7-6.1 8-11.3 8-1.1 0-2.2-.2-3.2-.5l6.5 5.1C37.6 40.9 43.6 34 43.6 24c0-1.3-.1-2.7-.4-3.9z"
      />
    </svg>
  );
}

export default GoogleIcon;
