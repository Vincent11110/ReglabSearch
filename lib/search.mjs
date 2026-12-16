// Party-specific fields must refer to the same party. Free text can also match another party in that dossier.
const partyMatch=`($6='' OR strpos(lower(m.display_name),lower($6))>0)
  AND ($10='' OR strpos(lower(m.client_number),lower($10))>0)
  AND ($11='' OR strpos(lower(m.rlc),lower($11))>0)`
export const searchSQL=`WITH hits AS MATERIALIZED (
  SELECT id,count(*) OVER() AS total,
    CASE WHEN $4='naam' THEN name END AS alpha,
    CASE WHEN $4='nummer' THEN office_number END AS number,
    CASE WHEN $4='oud' THEN opened_on END AS oldest,
    CASE WHEN $4='datum' THEN opened_on END AS newest,
    CASE WHEN lower(coalesce(nullif($9,''),nullif($8,''),nullif($11,''),nullif($10,''),nullif($6,''),nullif($7,''),$1))=ANY(terms) THEN 0
      WHEN starts_with(name,lower(coalesce(nullif($7,''),$1))) THEN 1 ELSE 2 END AS rank,name COLLATE "C" AS sortname
  FROM available_index idx
  WHERE ($2::date IS NULL OR opened_on >= $2) AND ($3::date IS NULL OR opened_on <= $3)
    AND ($7='' OR strpos(name,lower($7))>0)
    AND ($8='' OR strpos(lower(office_number),lower($8))>0)
    AND (($6='' AND $9='' AND $10='' AND $11='') OR EXISTS (
      SELECT 1 FROM available_cases m WHERE m.version_id=idx.id
        AND ($9='' OR strpos(lower(m.rlm),lower($9))>0) AND ${partyMatch}
    ))
    AND ($1='' OR search_text LIKE '%'||replace(replace(replace(lower($1),'!','!!'),'%','!%'),'_','!_')||'%' ESCAPE '!')
  ORDER BY alpha,number,oldest,newest DESC NULLS LAST,rank,sortname,id LIMIT 25 OFFSET $5
),page AS (SELECT id,total,row_number() OVER(ORDER BY alpha,number,oldest,newest DESC NULLS LAST,rank,sortname,id) AS pos FROM hits)
SELECT m.*,p.total FROM page p JOIN available_cases m ON m.version_id=p.id
WHERE ($1='' AND ${partyMatch}) OR ($1<>'' AND strpos(lower(concat_ws(chr(31),m.title,m.display_name,m.rlm,m.office_number,m.rlc,m.client_number)),lower($1))>0) OR (($6<>'' OR $10<>'' OR $11<>'') AND ${partyMatch})
ORDER BY p.pos,m.role_label`
