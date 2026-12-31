export type InquiryFormSettings={template:string;placeholder:string;version:number};
export const defaultInquiryForm:InquiryFormSettings={
  template:'',
  placeholder:'제작 목적, 영상 길이, 희망 일정이나 예산을 알려 주시면 답변에 도움이 됩니다.',
  version:0,
};
export const templateLimit=1500;
export const placeholderLimit=300;
