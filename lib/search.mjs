export const searchSQL=`WITH hits AS MATERIALIZED (
  SELECT id,count(*) OVER() AS total,
    CASE WHEN $4='naam' THEN name END AS alpha,
    CASE WHEN $4='nummer' THEN office_number END AS number,
    CASE WHEN $4='oud' THEN opened_on END AS oldest,
    CASE WHEN $4='datum' THEN opened_on END AS newest,
    CASE WHEN lower($1)=ANY(terms) THEN 0 WHEN starts_with(name,lower($1)) THEN 1 ELSE 2 END AS rank,name COLLATE "C" AS sortname
  FROM available_index
  WHERE ($2::date IS NULL OR opened_on >= $2) AND ($3::date IS NULL OR opened_on <= $3)
    AND search_text LIKE '%'||replace(replace(replace(lower($1),'!','!!'),'%','!%'),'_','!_')||'%' ESCAPE '!'
  ORDER BY alpha,number,oldest,newest DESC NULLS LAST,rank,sortname,id LIMIT 25 OFFSET $5
),page AS (SELECT id,total,row_number() OVER(ORDER BY alpha,number,oldest,newest DESC NULLS LAST,rank,sortname,id) AS pos FROM hits)
SELECT m.*,p.total FROM page p JOIN available_cases m ON m.version_id=p.id
WHERE strpos(lower(concat_ws(chr(31),m.title,m.display_name,m.rlm,m.office_number,m.rlc,m.client_number)),lower($1))>0
ORDER BY p.pos,m.role_label`
