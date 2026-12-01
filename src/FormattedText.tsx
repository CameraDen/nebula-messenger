import type { ReactNode } from 'react';

// Small, bounded inline grammar. HTML, URLs and images are always ordinary text.
export function formattedNodes(source:string,depth=0):ReactNode[]{
  if(depth>=6)return [source];
  const nodes:ReactNode[]=[];
  const pattern=/`([^`\n]+)`|\*\*([^\n]+?)\*\*(?!\*)|__([^\n]+?)__|~~([^\n]+?)~~|\*([^*\n]+)\*/g;
  let start=0,match:RegExpExecArray|null;
  while((match=pattern.exec(source))){
    if(match.index>start)nodes.push(source.slice(start,match.index));
    const key=match.index;
    if(match[1]!==undefined)nodes.push(<code key={key}>{match[1]}</code>);
    else if(match[2]!==undefined)nodes.push(<strong key={key}>{formattedNodes(match[2],depth+1)}</strong>);
    else if(match[3]!==undefined)nodes.push(<u key={key}>{formattedNodes(match[3],depth+1)}</u>);
    else if(match[4]!==undefined)nodes.push(<s key={key}>{formattedNodes(match[4],depth+1)}</s>);
    else nodes.push(<em key={key}>{formattedNodes(match[5],depth+1)}</em>);
    start=pattern.lastIndex;
  }
  if(start<source.length)nodes.push(source.slice(start));
  return nodes;
}
export function FormattedText({body,format}:{body:string;format?:string}){
  return <>{format==='markdown'?formattedNodes(body):body}</>;
}
