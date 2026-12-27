// Server-only collection. One bounded document per public repository.
export async function restoreIssueIndex(db, snapshot) {
  const collection=db.collection('publicIssueIndex');
  const saved=await collection.get();
  const rows=new Map(snapshot.repos.map(r=>[r.repo,{...r,updatedAt:snapshot.updatedAt}]));
  for(const doc of saved.docs){const row=doc.data();if(rows.has(row.repo)&&row.updatedAt>rows.get(row.repo).updatedAt)rows.set(row.repo,row);}
  const stored=new Map(saved.docs.map(d=>[d.data().repo,d.data()]));
  const pending=[...rows.values()].filter(row=>!stored.has(row.repo)||row.updatedAt>stored.get(row.repo).updatedAt);
  for(let start=0;start<pending.length;start+=25){
    const chunk=pending.slice(start,start+25);
    if(db.batch){const batch=db.batch();for(const row of chunk){if(Buffer.byteLength(JSON.stringify(row))>800000)throw Error("Issue index repository exceeds storage budget");batch.set(collection.doc(encodeURIComponent(row.repo)),row);}await batch.commit();}
    else for(const row of chunk)await saveIssueRepository(db,row);
  }
  return {...snapshot,repos:[...rows.values()]};
}
export async function saveIssueRepository(db,row) {
  const json=JSON.stringify(row);
  if(Buffer.byteLength(json)>800000)throw Error('Issue index repository exceeds storage budget');
  await db.collection('publicIssueIndex').doc(encodeURIComponent(row.repo)).set(JSON.parse(json));
}
