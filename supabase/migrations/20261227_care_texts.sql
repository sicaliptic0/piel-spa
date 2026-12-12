-- Aftercare texts per treatment, approved by the clinic on 2026-12-12.
-- Replaces 8 texts by id and adds 14; running it again adds nothing (new ones match by title).
begin;

update public.recommendation_templates set updated_at = now(),
  service_codes = array['ENDOLIFTING', 'S-23889BC3-5A44-4257-B33D-AD0F0476730D']::text[],
  title = $t$Cuidados después de tu endolifting de cara y cuello$t$,
  body = $t$Estas indicaciones te ayudan a bajar la inflamación y a lograr un resultado más uniforme.

CUÁNDO PUEDES VOLVER A
- Maquillaje en los puntos de entrada: 48 horas
- Ejercicio intenso y cargar peso: 1 semana
- Alcohol y tabaco: 1 semana
- Sauna, jacuzzi y piscina: 1 semana
- Faciales y tratamientos con calor: 2 semanas
- Sol directo: evítalo 1 mes

QUÉ ES NORMAL
- Hinchazón de la cara y el cuello. Es mayor entre el día 2 y el 4 y baja poco a poco en 1 a 2 semanas.
- Sensibilidad, ardor leve, tirantez y pequeños moretones.
- Zonas un poco duras o con bolitas debajo de la piel durante 2 a 4 semanas.
- Un poco de líquido claro o rosado por los puntos de entrada durante las primeras 24 horas.

MEDICAMENTOS
- Si tu médico te recetó un antibiótico, tómalo exactamente como te lo indicó y completa los días aunque te sientas bien.
- Si tienes alergia a algún antibiótico, avísanos antes de empezar. Si te salen ronchas o comezón intensa, suspéndelo y llámanos.
- Para el dolor puedes tomar acetaminofén (Tylenol) de 500 mg: 1 o 2 tabletas cada 8 horas, sin pasar de 6 tabletas (3,000 mg) en 24 horas. Revisa que tus otros medicamentos no lo contengan.
- Evita ibuprofeno, naproxeno y aspirina para el dolor durante 7 días. Si tomas aspirina por indicación médica, no la suspendas por tu cuenta.

PRIMERAS 48 HORAS
- Aplica compresas frías envueltas en un paño por 10 a 15 minutos cada hora durante el día. Nunca pongas hielo directo sobre la piel.
- Duerme boca arriba, con la cabeza elevada con 2 almohadas, durante la primera semana.
- Lava los puntos de entrada con agua y jabón neutro, sécalos con toques y aplica la pomada indicada. No retires las costras.
- Bebe agua y evita los alimentos muy salados.

FAJA DE CUELLO Y MENTÓN
- Primeras 24 horas: todo el tiempo, salvo para asearte.
- Del día 2 al día 7: para dormir y algunas horas durante el día.

DRENAJE LINFÁTICO
- Empieza a partir del día 3 (72 horas), no antes.
- De 2 a 3 sesiones por semana durante 2 a 3 semanas, entre 6 y 8 sesiones en total.
- Debe hacerlo un terapeuta con experiencia en drenaje después de procedimientos.

AUTOMASAJE EN CASA
Desde el día 3 hasta completar 3 semanas, 1 o 2 veces al día, de 5 a 10 minutos. Usa crema o aceite suave y una presión muy ligera. Repite cada movimiento de 5 a 10 veces.
1. Haz círculos suaves en el hueco arriba de las clavículas, a ambos lados.
2. Cuello: desliza desde debajo de las orejas, por los lados, hasta las clavículas.
3. Papada: desliza desde el centro de la barbilla hasta debajo de la oreja y baja por el cuello.
4. Mejillas: desliza desde la boca y la nariz hacia las orejas y baja por el cuello.
5. Termina repitiendo el paso 1.
No presiones los puntos de entrada la primera semana. Si un movimiento duele, suspéndelo.

TUS RESULTADOS
El efecto tensor se nota desde el inicio. El resultado final aparece entre los 3 y los 6 meses.

TUS CITAS DE CONTROL
- 7 días: revisión de los puntos de entrada y la inflamación.
- 1, 3 y 6 meses: revisión y fotografías.

LLÁMANOS DE INMEDIATO SI TIENES
- Dolor que aumenta o que no se controla con Tylenol.
- Ampollas o piel muy roja, morada, pálida u oscura.
- Fiebre mayor de 38 °C (100.4 °F), calor intenso o pus en los puntos de entrada.
- Inflamación de un solo lado que crece rápido.
- Sonrisa chueca o dificultad para mover el labio inferior.

ES UNA EMERGENCIA: LLAMA AL 911
- Dificultad para respirar o hinchazón de labios, lengua o garganta.
- Dificultad para tragar.
- Dolor en el pecho, desmayo, confusión o convulsiones.
- Zumbido en los oídos o adormecimiento alrededor de la boca en las primeras 24 horas.$t$
where id = '1caf5a40-1e4c-4fd1-bd05-d3d23337c96b';

update public.recommendation_templates set updated_at = now(),
  service_codes = array['BE-02']::text[],
  title = $t$Cuidados después de tu bioestimulador de ácido poliláctico (Sculptra y Reversal NEO)$t$,
  body = $t$Tu bioestimulador contiene ácido poli-L-láctico (PLLA), que ayuda a tu piel a producir colágeno de forma gradual. El masaje es la parte más importante de tu cuidado en casa.

MASAJE 5-5-5
- Empieza 24 horas después del procedimiento.
- Masajea cada zona tratada durante 5 minutos, 5 veces al día, durante 5 días.
- Hazlo con las manos limpias y una crema suave. Ayuda a distribuir el producto y a prevenir nódulos.

CUÁNDO PUEDES VOLVER A
- Maquillaje: 12 a 24 horas
- Ejercicio intenso: 24 a 48 horas
- Alcohol: 24 a 48 horas
- Sauna y calor intenso: 48 a 72 horas
- Antiinflamatorios: 72 horas
- Faciales, láser o radiofrecuencia: 2 semanas

QUÉ ES NORMAL
- Hinchazón, moretones, sensibilidad o pequeños bultitos los primeros días.
- Que el volumen del primer día baje en poco tiempo: es el líquido de la aplicación. El resultado real llega después.

EN CASA
- Aplica compresas frías envueltas en un paño por 10 a 15 minutos si hay hinchazón. Nunca pongas hielo directo sobre la piel.
- Si tienes molestias, puedes tomar acetaminofén (Tylenol) según la etiqueta. Evita ibuprofeno, naproxeno y aspirina para el dolor durante 72 horas. Si tomas aspirina por indicación médica, no la suspendas por tu cuenta.
- Duerme con la cabeza un poco elevada las primeras noches.
- Usa protector solar FPS 50 todos los días.
- Evita el cigarrillo y la marihuana los primeros días.

TUS RESULTADOS
El cambio es gradual. Empieza a notarse entre las 4 y 6 semanas y continúa durante los meses siguientes.

LLÁMANOS DE INMEDIATO SI TIENES
- Dolor intenso o que aumenta en lugar de bajar.
- Piel pálida, blanca, gris, azulada o con manchas moradas en forma de red.
- Hinchazón que aumenta después del segundo día, sobre todo de un solo lado.
- Calor, enrojecimiento que se extiende, pus o fiebre.
- Bultos duros, dolorosos o que crecen, aunque aparezcan semanas después.

ES UNA EMERGENCIA: LLAMA AL 911
- Dificultad para respirar o hinchazón de labios, lengua o garganta.
- Cambios o pérdida de la visión.
- Dificultad para hablar, confusión, cara caída, debilidad o adormecimiento de un lado del cuerpo, o dolor de cabeza intenso y repentino.$t$
where id = '52ed9070-18c8-45d8-853a-0894600f82a6';

update public.recommendation_templates set updated_at = now(),
  service_codes = array['RD-01', 'RD-02', 'S-61F341EE-25E2-42BE-B75B-1122F521386D']::text[],
  title = $t$Cuidados después de tu relleno de ácido hialurónico$t$,
  body = $t$Sigue estas indicaciones durante los próximos días para cuidar tu resultado.

CUÁNDO PUEDES VOLVER A
- Maquillaje: 12 a 24 horas
- Ejercicio intenso: 24 a 48 horas
- Alcohol: 24 a 48 horas
- Sol y calor intenso: 48 horas
- Faciales, láser o radiofrecuencia: 2 semanas

QUÉ ES NORMAL
- Hinchazón, moretones, sensibilidad o pequeñas irregularidades. Suelen mejorar entre 3 y 7 días.
- Que un lado se hinche un poco más que el otro los primeros días.

EN CASA
- No masajees, presiones ni manipules la zona, salvo que te lo indiquemos.
- Aplica compresas frías envueltas en un paño por 10 a 15 minutos si hay hinchazón. Nunca pongas hielo directo sobre la piel.
- Si tienes molestias, puedes tomar acetaminofén (Tylenol) según la etiqueta. Evita ibuprofeno, naproxeno y aspirina para el dolor. Si tomas aspirina por indicación médica, no la suspendas por tu cuenta.
- Puedes tomar árnica en pastillas como apoyo para los moretones, si no tienes alergias ni tomas anticoagulantes.
- Duerme con la cabeza un poco elevada las primeras noches.
- Evita el cigarrillo y la marihuana los primeros días.
- Usa protector solar FPS 50 todos los días.

SI TRATAMOS TUS LABIOS
- Evita besos, pajillas y comidas muy calientes durante 24 horas.
- Mantén los labios hidratados con un bálsamo suave.
- Si te sale fuego labial (herpes), avísanos el mismo día.

TUS RESULTADOS
El resultado final se aprecia cuando baja la hinchazón, por lo general entre 2 y 3 semanas.

LLÁMANOS DE INMEDIATO SI TIENES
- Dolor intenso o que aumenta en lugar de bajar.
- Piel pálida, blanca, gris, azulada o con manchas moradas en forma de red.
- Hinchazón que aumenta después del segundo día, sobre todo de un solo lado.
- Calor, enrojecimiento que se extiende, pus o fiebre.
- Bultos duros, dolorosos o que crecen, aunque aparezcan semanas después.

ES UNA EMERGENCIA: LLAMA AL 911
- Dificultad para respirar o hinchazón de labios, lengua o garganta.
- Cambios o pérdida de la visión.
- Dificultad para hablar, confusión, cara caída, debilidad o adormecimiento de un lado del cuerpo, o dolor de cabeza intenso y repentino.$t$
where id = '4efc2e22-9792-4185-9577-4c232c7baab1';

update public.recommendation_templates set updated_at = now(),
  service_codes = array['TOXINA-UNIDAD']::text[],
  title = $t$Cuidados después de tu toxina botulínica (Botox) en cara o cuello$t$,
  body = $t$Sigue estas indicaciones durante los próximos días para cuidar tu resultado.

CUÁNDO PUEDES VOLVER A
- Recostarte o agachar la cabeza: 4 horas
- Maquillaje: 24 horas
- Alcohol y cigarrillo: 24 horas
- Ejercicio intenso: 48 horas
- Sauna y vapor: 48 horas
- Antiinflamatorios: 48 horas

LAS PRIMERAS 4 HORAS
- Mantén la cabeza erguida. No te acuestes ni te inclines hacia adelante.
- Evita movimientos bruscos de cabeza y cuello.

QUÉ ES NORMAL
- Un pequeño nódulo, sensibilidad o moretón en los puntos de aplicación. Es temporal.
- Sensación de anestesia local por un rato.

EN CASA
- No toques ni masajees la zona tratada durante 24 horas.
- Si hay hinchazón, aplica frío envuelto en un paño 3 veces al día.
- Si tienes molestias, puedes tomar acetaminofén (Tylenol) según la etiqueta. Evita ibuprofeno, naproxeno y aspirina para el dolor durante 48 horas. Si tomas aspirina por indicación médica, no la suspendas por tu cuenta.
- No fumes cigarrillo ni marihuana durante 24 horas.
- Usa protector solar FPS 50 todos los días.

TUS RESULTADOS
El efecto empieza a notarse entre 3 y 7 días y se aprecia por completo alrededor de las 2 semanas.

LLÁMANOS DE INMEDIATO SI TIENES
- Caída marcada de un párpado.
- Visión doble o borrosa.
- Dolor intenso, calor, pus o fiebre.

ES UNA EMERGENCIA: LLAMA AL 911
- Dificultad para respirar o hinchazón de labios, lengua o garganta.
- Dificultad para tragar o hablar, o debilidad en el cuerpo, aunque aparezca días después.$t$
where id = 'bcb400dd-fc00-4cf0-80ec-8c603b3289d7';

update public.recommendation_templates set updated_at = now(),
  service_codes = '{}'::text[],
  title = $t$Cuidados después de tu toxina botulínica (Botox) en axilas$t$,
  body = $t$Sigue estas indicaciones para lograr un mejor control de la sudoración.

CUÁNDO PUEDES VOLVER A
- Desodorante: 24 horas
- Afeitarte las axilas: 24 horas
- Alcohol: 24 horas
- Ejercicio intenso: 24 a 48 horas
- Agua muy caliente y sauna: 24 a 48 horas
- Antiinflamatorios: 48 horas

QUÉ ES NORMAL
- Molestia leve o pequeños moretones en los puntos de aplicación.

EN CASA
- No masajees ni presiones la zona tratada.
- Usa ropa holgada y transpirable los primeros días.
- Si tienes molestias, puedes tomar acetaminofén (Tylenol) según la etiqueta. Evita ibuprofeno, naproxeno y aspirina para el dolor durante 48 horas. Si tomas aspirina por indicación médica, no la suspendas por tu cuenta.

TUS RESULTADOS
La sudoración empieza a bajar entre 3 y 7 días, con efecto completo alrededor de las 2 semanas. Suele durar entre 4 y 6 meses.

LLÁMANOS DE INMEDIATO SI TIENES
- Dolor intenso, calor, enrojecimiento marcado, secreción o fiebre.

ES UNA EMERGENCIA: LLAMA AL 911
- Dificultad para respirar o hinchazón de labios, lengua o garganta.
- Dificultad para tragar o hablar, o debilidad en el cuerpo, aunque aparezca días después.$t$
where id = '89c97292-1fb2-42a0-8169-f6e5e26877c0';

update public.recommendation_templates set updated_at = now(),
  service_codes = '{}'::text[],
  title = $t$Cuidados después de tu hialuronidasa (disolución de ácido hialurónico)$t$,
  body = $t$La hialuronidasa se aplicó para disolver o corregir el ácido hialurónico en la zona tratada.

CUÁNDO PUEDES VOLVER A
- Maquillaje: 12 a 24 horas
- Ejercicio intenso: 24 horas
- Alcohol: 24 horas
- Masajear la zona: 24 horas, si te lo indicamos
- Sol, sauna y calor: 24 a 48 horas
- Antiinflamatorios: 48 horas

QUÉ ES NORMAL
- Hinchazón, enrojecimiento, moretones o sensibilidad durante los primeros días.

EN CASA
- Aplica compresas frías envueltas en un paño por 10 a 15 minutos, 2 o 3 veces al día. Nunca pongas hielo directo sobre la piel.
- No masajees, presiones ni manipules la zona durante 24 horas, salvo que te lo indiquemos.
- Si tienes molestias, puedes tomar acetaminofén (Tylenol) según la etiqueta. Evita ibuprofeno, naproxeno y aspirina para el dolor durante 48 horas. Si tomas aspirina por indicación médica, no la suspendas por tu cuenta.
- Evita el cigarrillo y la marihuana los primeros días.
- Bebe suficiente agua.

TUS RESULTADOS
El efecto comienza en minutos u horas, pero el resultado se evalúa entre 3 y 7 días después. A veces se necesita una segunda aplicación.

LLÁMANOS DE INMEDIATO SI TIENES
- Dolor fuera de lo esperado.
- Piel muy pálida o que cambia de color.
- Ronchas o comezón.

ES UNA EMERGENCIA: LLAMA AL 911
- Dificultad para respirar o hinchazón de labios, lengua o garganta.
- Ronchas por todo el cuerpo, mareo intenso o desmayo.
- Cambios o pérdida de la visión.$t$
where id = '31a4e238-0550-4c0c-812e-caecb5b0a040';

update public.recommendation_templates set updated_at = now(),
  service_codes = '{}'::text[],
  title = $t$Protocolo para hiperpigmentación periocular (ojeras oscuras)$t$,
  body = $t$Este protocolo cuida la piel delicada del contorno de ojos y ayuda a aclarar las ojeras oscuras de forma gradual. Combina una rutina sencilla en casa con sesiones en la clínica.

LO QUE VAS A USAR
- Limpiador suave para rostro y contorno de ojos.
- Sérum despigmentante para ojeras: Mesoestetic Melan Tran3x Concentrate.
- Crema hidratante para el contorno de ojos, sin fragancia.
- Protector solar FPS 50 con color (con óxidos de hierro).

EN LA MAÑANA
1. Lava con agua tibia y seca con toques suaves, sin frotar.
2. Aplica 1 sola gota del sérum sobre la ojera con el dedo anular. No lo pongas en el párpado ni en el borde del ojo. Espera 2 minutos.
3. Aplica una capa delgada de la crema de contorno de ojos.
4. Aplica el protector solar con color y usa gafas de sol al salir.

EN LA NOCHE
1. Lava con el mismo limpiador suave.
2. Aplica nuevamente la crema de contorno de ojos.

SI TIENES UNA CREMA DESPIGMENTANTE RECETADA PARA EL ROSTRO
- Úsala solo donde y cuando te lo indicó tu médico.
- No la apliques en ojeras ni párpados: puede irritar y oscurecer más la zona.

QUÉ EVITAR
- Frotarte los ojos o retirar el maquillaje con fuerza.
- Retinol, ácidos y exfoliantes cerca de los ojos, salvo que te lo indiquemos.
- El sol directo sin gafas ni protector.

TUS SESIONES EN LA CLÍNICA
- Sesión 1: semana 3
- Sesión 2: semana 7
- Sesión 3: semana 11
- Sesión 4 y evaluación: semana 15

SUSPENDE LOS PRODUCTOS Y LLÁMANOS SI TIENES
- Ardor, enrojecimiento o hinchazón que no se quita.
- Piel que se oscurece, se agrieta o se pela.
- Dolor en el ojo. Si tu visión cambia de repente, acude a urgencias.$t$
where id = 'ac417e80-52ad-43f4-be62-221d5c0e8ad2';

update public.recommendation_templates set updated_at = now(),
  service_codes = '{}'::text[],
  title = $t$Guía rápida: endoláser de cara y cuello$t$,
  body = $t$Aquí tienes lo más importante sobre el endoláser antes de tu valoración.

QUÉ ES
Es un procedimiento mínimamente invasivo. Usa una fibra óptica láser muy fina para tratar la grasa localizada, definir la papada y tensar la piel desde el interior.

CÓMO FUNCIONA
- El calor del láser actúa sobre la grasa y estimula el colágeno y la elastina.
- Los tejidos se contraen y dan un efecto de lifting progresivo, sin cirugía abierta.

EL DÍA DEL PROCEDIMIENTO
1. Aplicamos anestesia local en la zona.
2. Realizamos el tratamiento con la fibra láser, entre 45 y 90 minutos.
3. Colocamos una mentonera de compresión.

TU RECUPERACIÓN
- La mayoría de las personas retoma sus actividades cotidianas en 24 a 48 horas.
- Es normal tener inflamación, tirantez y moretones durante los primeros días.

TUS RESULTADOS
- Puedes notar cambios desde las primeras semanas.
- Se aprecia mejor entre la semana 5 y la 8, y sigue mejorando entre los 3 y 6 meses.
- El resultado varía de una persona a otra.

RIESGOS QUE DEBES CONOCER
- Inflamación prolongada, moretones, durezas temporales o enrojecimiento.
- Con menos frecuencia: quemadura, infección, irregularidades, cambios de sensibilidad o debilidad temporal de un músculo de la cara.
- En tu valoración revisamos si este tratamiento es adecuado para ti.

INVERSIÓN
- Cara y cuello: $2,000
- Solo cara: $1,200
- Solo cuello: $1,200

QUÉ INCLUYE
- Procedimiento completo de endoláser.
- Medicamentos postoperatorios para la casa.
- Mentonera de compresión.
- 2 sesiones de ultrasonido para apoyar la recuperación.
- Consulta de seguimiento.$t$
where id = 'f4c6b568-2338-49a9-abc1-10a33004a012';

insert into public.recommendation_templates (title, service_codes, body)
select $t$Cuidados después de tu endolifting de brazos$t$, array['S-64F0D215-5355-4B27-AEF4-83A18E4C98BC']::text[], $t$Estas indicaciones te ayudan a bajar la inflamación y a que la piel de tus brazos se tense de manera uniforme.

CUÁNDO PUEDES VOLVER A
- Rutina diaria: 24 a 48 horas
- Cargar peso: 2 semanas
- Ejercicio de brazos: 2 a 3 semanas
- Sauna y baños calientes: 2 semanas
- Piscina y mar: cuando cierren los puntos
- Alcohol: 1 semana

QUÉ ES NORMAL
- Inflamación, moretones, sensibilidad y sensación de tirantez. Suelen ser mayores los primeros 3 o 4 días.
- Un poco de líquido claro o rosado en los puntos de entrada durante las primeras 24 horas.
- Zonas duras o adormecidas por algunas semanas mientras los tejidos se recuperan.

PRIMERAS 48 HORAS
- Descansa con los brazos apoyados sobre almohadas, un poco más altos que el pecho.
- Aplica compresas frías envueltas en un paño por 10 a 15 minutos si hay hinchazón. Nunca pongas hielo directo sobre la piel.
- Mueve las manos, los codos y los hombros con suavidad varias veces al día.
- Toma solo los medicamentos que te indicó tu médico. No uses ibuprofeno, naproxeno ni aspirina para el dolor sin consultarnos. Si tomas aspirina por indicación médica, no la suspendas por tu cuenta.

MANGA DE COMPRESIÓN
- Úsala durante 3 semanas. La primera semana, día y noche, salvo para asearte. Después, en casa y para dormir.
- Debe sentirse firme, sin dolor. Si se te duermen los dedos, se ponen fríos o cambian de color, retírala y llámanos.

PUNTOS DE ENTRADA
- Lávalos con agua y jabón neutro y sécalos con toques suaves.
- No retires las costras ni apliques desodorante, perfume o crema encima hasta que cierren.
- No te depiles ni te afeites las axilas o los brazos hasta que cierren los puntos.

EN CASA
- Duerme boca arriba y evita apoyarte sobre los brazos la primera semana.
- Camina todos los días desde el primero.
- Usa protector solar FPS 50 si la zona queda expuesta.

DRENAJE LINFÁTICO
- Empieza a partir del día 3 (72 horas), no antes.
- De 2 a 3 sesiones por semana, entre 6 y 8 sesiones en total.
- Debe hacerlo un terapeuta con experiencia en drenaje después de procedimientos, con presión muy suave. No debe doler.

TUS RESULTADOS
Puedes notar un cambio desde las primeras semanas. La piel sigue tensándose de forma gradual entre los 3 y los 6 meses.

LLÁMANOS DE INMEDIATO SI TIENES
- Dolor que aumenta o que no se controla con el medicamento indicado.
- Ampollas o piel muy roja, morada, pálida u oscura.
- Fiebre mayor de 38 °C (100.4 °F), calor intenso, mal olor o pus en los puntos de entrada.
- Inflamación de un solo lado que crece rápido, o una zona con líquido que se mueve al tocarla.
- Adormecimiento o debilidad que no mejora.

ES UNA EMERGENCIA: LLAMA AL 911
- Dificultad para respirar o hinchazón de labios, lengua o garganta.
- Dolor en el pecho, desmayo, confusión o convulsiones.
- Zumbido en los oídos o adormecimiento alrededor de la boca en las primeras 24 horas.$t$
where not exists (select 1 from public.recommendation_templates where title = $t$Cuidados después de tu endolifting de brazos$t$);

insert into public.recommendation_templates (title, service_codes, body)
select $t$Cuidados después de tu endolifting de abdomen y espalda$t$, array['S-69090EBB-3590-4528-9092-D517535553FA']::text[], $t$Estas indicaciones te ayudan a bajar la inflamación, cuidar la piel y lograr un resultado más uniforme.

CUÁNDO PUEDES VOLVER A
- Rutina diaria: 2 a 3 días
- Cargar peso: 2 a 3 semanas
- Ejercicio intenso: 3 a 4 semanas
- Sauna y baños calientes: 2 semanas
- Piscina y mar: cuando cierren los puntos
- Alcohol: 1 semana

QUÉ ES NORMAL
- Inflamación, moretones, sensibilidad y sensación de tirantez. Suelen ser mayores los primeros 3 o 4 días.
- Un poco de líquido claro o rosado en los puntos de entrada durante las primeras 24 horas.
- Zonas duras, irregulares o adormecidas por algunas semanas mientras los tejidos se recuperan.

PRIMERAS 48 HORAS
- Descansa, pero levántate y camina unos minutos varias veces al día. Caminar ayuda a la circulación.
- Aplica compresas frías envueltas en un paño por 10 a 15 minutos si hay hinchazón. Nunca pongas hielo directo sobre la piel.
- Levántate despacio y con ayuda si sientes mareo.
- Toma solo los medicamentos que te indicó tu médico. No uses ibuprofeno, naproxeno ni aspirina para el dolor sin consultarnos. Si tomas aspirina por indicación médica, no la suspendas por tu cuenta.

FAJA DE COMPRESIÓN
- Úsala durante 30 días. Las primeras 2 semanas, día y noche, salvo para asearte. Después, en casa y para dormir.
- Debe quedar lisa, firme y sin pliegues. Si te duele, te marca la piel o te cuesta respirar, retírala y llámanos.

PUNTOS DE ENTRADA
- Lávalos con agua y jabón neutro y sécalos con toques suaves.
- No retires las costras ni apliques cremas o perfumes encima hasta que cierren.
- Usa ropa limpia, suave y holgada sobre la faja.

EN CASA
- Duerme en la posición que no presione la zona: boca arriba si tratamos el abdomen; de lado o boca abajo si tratamos la espalda.
- Bebe agua y evita los alimentos muy salados.

DRENAJE LINFÁTICO
- Empieza a partir del día 3 (72 horas), no antes.
- 2 sesiones por semana durante 4 semanas, 8 sesiones en total.
- Debe hacerlo un terapeuta con experiencia en drenaje después de procedimientos, con presión muy suave. No debe doler.

TUS RESULTADOS
La inflamación baja poco a poco durante las primeras semanas. La piel sigue tensándose de forma gradual entre los 3 y los 6 meses.

LLÁMANOS DE INMEDIATO SI TIENES
- Dolor que aumenta o que no se controla con el medicamento indicado.
- Ampollas o piel muy roja, morada, pálida u oscura.
- Fiebre mayor de 38 °C (100.4 °F), calor intenso, mal olor o pus en los puntos de entrada.
- Inflamación de un solo lado que crece rápido, o una zona con líquido que se mueve al tocarla.
- Adormecimiento o debilidad que no mejora.

ES UNA EMERGENCIA: LLAMA AL 911
- Dificultad para respirar o hinchazón de labios, lengua o garganta.
- Dolor en el pecho, desmayo, confusión o convulsiones.
- Zumbido en los oídos o adormecimiento alrededor de la boca en las primeras 24 horas.
- Dolor, hinchazón o enrojecimiento en una pierna: acude a urgencias.$t$
where not exists (select 1 from public.recommendation_templates where title = $t$Cuidados después de tu endolifting de abdomen y espalda$t$);

insert into public.recommendation_templates (title, service_codes, body)
select $t$Cuidados después de tu bioestimulador de hidroxiapatita de calcio (Radiesse y Reversal Core)$t$, array['BE-01']::text[], $t$Tu bioestimulador contiene hidroxiapatita de calcio (CaHA). Da soporte a la piel y estimula tu colágeno. A diferencia de otros bioestimuladores, aquí no debes masajear la zona por tu cuenta.

CUÁNDO PUEDES VOLVER A
- Maquillaje: 24 horas
- Sol y calor intenso: 24 a 48 horas
- Ejercicio intenso: 24 a 48 horas
- Alcohol: 24 a 48 horas
- Sauna y vapor: 48 a 72 horas
- Faciales, láser o radiofrecuencia: 2 semanas

QUÉ ES NORMAL
- Enrojecimiento, hinchazón, moretones, sensibilidad o comezón durante unos días.
- Sentir la zona un poco más firme al tacto al principio.

EN CASA
- No masajees, presiones ni muevas mucho la zona durante las primeras 24 horas. Después, tampoco la masajees si no te lo indicamos.
- Aplica compresas frías envueltas en un paño por 10 a 15 minutos si hay hinchazón. Nunca pongas hielo directo sobre la piel.
- Si tienes molestias, puedes tomar acetaminofén (Tylenol) según la etiqueta. Evita ibuprofeno, naproxeno y aspirina para el dolor durante 48 horas. Si tomas aspirina por indicación médica, no la suspendas por tu cuenta.
- Si tratamos el rostro, duerme con la cabeza un poco elevada la primera noche.
- Usa protector solar FPS 50 todos los días.
- Si te harán una radiografía o tomografía, avisa que tienes este producto: puede verse en la imagen.

TUS RESULTADOS
Parte del efecto se nota desde el inicio. La firmeza sigue mejorando durante los meses siguientes, mientras se forma colágeno nuevo.

LLÁMANOS DE INMEDIATO SI TIENES
- Dolor intenso o que aumenta en lugar de bajar.
- Piel pálida, blanca, gris, azulada o con manchas moradas en forma de red.
- Hinchazón que aumenta después del segundo día, sobre todo de un solo lado.
- Calor, enrojecimiento que se extiende, pus o fiebre.
- Bultos duros, dolorosos o que crecen, aunque aparezcan semanas después.

ES UNA EMERGENCIA: LLAMA AL 911
- Dificultad para respirar o hinchazón de labios, lengua o garganta.
- Cambios o pérdida de la visión.
- Dificultad para hablar, confusión, cara caída, debilidad o adormecimiento de un lado del cuerpo, o dolor de cabeza intenso y repentino.$t$
where not exists (select 1 from public.recommendation_templates where title = $t$Cuidados después de tu bioestimulador de hidroxiapatita de calcio (Radiesse y Reversal Core)$t$);

insert into public.recommendation_templates (title, service_codes, body)
select $t$Cuidados después de tu bioestimulación de ojeras (Juvelook)$t$, array['S-996F118D-732A-41C6-BC48-9971445A4CDC']::text[], $t$Tu tratamiento combina ácido poliláctico (PDLLA) y ácido hialurónico para mejorar la calidad de la piel del contorno de ojos. Es una zona muy delicada: trátala con suavidad.

CUÁNDO PUEDES VOLVER A
- Maquillaje de ojos: 24 horas
- Lentes de contacto: 24 horas
- Ejercicio intenso: 24 a 48 horas
- Alcohol: 24 a 48 horas
- Sauna y calor intenso: 48 a 72 horas
- Faciales, láser o radiofrecuencia: 2 semanas

QUÉ ES NORMAL
- Hinchazón, moretones, sensibilidad o pequeñas marcas en los puntos de aplicación.
- Que la hinchazón se note más al despertar durante los primeros días.

EN CASA
- No masajees, frotes ni presiones el contorno de ojos, salvo que te lo indiquemos. El masaje de otros bioestimuladores no aplica aquí.
- Aplica compresas frías envueltas en un paño, sin presionar, por 5 a 10 minutos.
- Duerme boca arriba y con la cabeza elevada las primeras 2 o 3 noches.
- Suspende la crema de ojos con retinol o ácidos durante 5 días.
- Si tienes molestias, puedes tomar acetaminofén (Tylenol) según la etiqueta. Evita ibuprofeno, naproxeno y aspirina para el dolor durante 72 horas. Si tomas aspirina por indicación médica, no la suspendas por tu cuenta.
- Usa protector solar apto para el contorno de ojos y gafas de sol.

TUS RESULTADOS
La mejoría es gradual y suele apreciarse a partir de las 4 a 8 semanas, según tu plan de sesiones.

LLÁMANOS DE INMEDIATO SI TIENES
- Dolor intenso o que aumenta en lugar de bajar.
- Piel pálida, blanca, gris, azulada o con manchas moradas en forma de red.
- Hinchazón que aumenta después del segundo día, sobre todo de un solo lado.
- Calor, enrojecimiento que se extiende, pus o fiebre.
- Bultos duros, dolorosos o que crecen, aunque aparezcan semanas después.

ES UNA EMERGENCIA: LLAMA AL 911
- Dificultad para respirar o hinchazón de labios, lengua o garganta.
- Cambios o pérdida de la visión.
- Dificultad para hablar, confusión, cara caída, debilidad o adormecimiento de un lado del cuerpo, o dolor de cabeza intenso y repentino.$t$
where not exists (select 1 from public.recommendation_templates where title = $t$Cuidados después de tu bioestimulación de ojeras (Juvelook)$t$);

insert into public.recommendation_templates (title, service_codes, body)
select $t$Cuidados después de tu bioestimulación con Revok 50$t$, array['S-B5FE8FEF-D679-453C-934D-467EAE14696F']::text[], $t$Revok 50 combina ácido hialurónico y aminoácidos. Se aplica en muchas microinyecciones para hidratar la piel y estimular tu propio colágeno. No necesita el masaje que se indica con otros bioestimuladores.

CUÁNDO PUEDES VOLVER A
- Tocar la zona: 6 horas
- Maquillaje: 24 horas
- Ejercicio intenso: 24 a 48 horas
- Alcohol: 24 a 48 horas
- Sauna, piscina y calor: 48 a 72 horas
- Retinol y ácidos: 7 días

QUÉ ES NORMAL
- Muchos puntitos o ronchitas pequeñas donde entró la aguja. Suelen bajar en 1 a 3 días.
- Enrojecimiento, comezón leve, sensibilidad o pequeños moretones.

EN CASA
- No masajees, rasques ni presiones los puntitos: el producto se integra por sí solo.
- Esa noche, limpia la zona con suavidad y con un limpiador sin ácidos ni gránulos.
- Usa una hidratante sencilla, sin fragancia, durante 7 días.
- Aplica compresas frías envueltas en un paño por 10 a 15 minutos si hay hinchazón. Nunca pongas hielo directo sobre la piel.
- Si tienes molestias, puedes tomar acetaminofén (Tylenol) según la etiqueta. Evita ibuprofeno, naproxeno y aspirina para el dolor durante 48 horas. Si tomas aspirina por indicación médica, no la suspendas por tu cuenta.
- Usa protector solar FPS 50 todos los días.

TUS RESULTADOS
La hidratación se nota primero. La firmeza y la textura mejoran de forma gradual. El plan habitual es de 3 sesiones, una por mes.

LLÁMANOS DE INMEDIATO SI TIENES
- Dolor intenso o que aumenta en lugar de bajar.
- Piel pálida, blanca, gris, azulada o con manchas moradas en forma de red.
- Hinchazón que aumenta después del segundo día, sobre todo de un solo lado.
- Calor, enrojecimiento que se extiende, pus o fiebre.
- Bultos duros, dolorosos o que crecen, aunque aparezcan semanas después.

ES UNA EMERGENCIA: LLAMA AL 911
- Dificultad para respirar o hinchazón de labios, lengua o garganta.
- Cambios o pérdida de la visión.
- Dificultad para hablar, confusión, cara caída, debilidad o adormecimiento de un lado del cuerpo, o dolor de cabeza intenso y repentino.$t$
where not exists (select 1 from public.recommendation_templates where title = $t$Cuidados después de tu bioestimulación con Revok 50$t$);

insert into public.recommendation_templates (title, service_codes, body)
select $t$Cuidados después de tu relleno bioestimulador Modelha Densify II$t$, array['S-079BBE6E-FF5B-41F1-88A6-5803F85E783E']::text[], $t$Modelha Densify II es un ácido hialurónico que da soporte a la piel y estimula tu colágeno. Se aplica en pocos puntos y más profundo, así que se cuida de forma parecida a un relleno.

CUÁNDO PUEDES VOLVER A
- Recostarte: 4 horas
- Maquillaje: 24 horas
- Ejercicio intenso: 24 a 48 horas
- Alcohol: 24 a 48 horas
- Sauna y calor intenso: 48 a 72 horas
- Faciales, láser o radiofrecuencia: 2 semanas

QUÉ ES NORMAL
- Hinchazón y moretones leves. Suelen mejorar en 48 a 72 horas.
- Sentir la zona más llena o un poco firme los primeros días.

EN CASA
- No masajees, presiones ni manipules la zona, salvo que te lo indiquemos.
- Duerme boca arriba y con la cabeza un poco elevada las primeras 2 noches.
- Evita masajes faciales y apoyar la cara con fuerza durante 2 semanas.
- Aplica compresas frías envueltas en un paño por 10 a 15 minutos si hay hinchazón. Nunca pongas hielo directo sobre la piel.
- Si tienes molestias, puedes tomar acetaminofén (Tylenol) según la etiqueta. Evita ibuprofeno, naproxeno y aspirina para el dolor durante 48 horas. Si tomas aspirina por indicación médica, no la suspendas por tu cuenta.
- Usa protector solar FPS 50 todos los días.

TUS RESULTADOS
Parte del efecto se nota desde el inicio. La densidad y la firmeza siguen mejorando durante las semanas siguientes.

LLÁMANOS DE INMEDIATO SI TIENES
- Dolor intenso o que aumenta en lugar de bajar.
- Piel pálida, blanca, gris, azulada o con manchas moradas en forma de red.
- Hinchazón que aumenta después del segundo día, sobre todo de un solo lado.
- Calor, enrojecimiento que se extiende, pus o fiebre.
- Bultos duros, dolorosos o que crecen, aunque aparezcan semanas después.

ES UNA EMERGENCIA: LLAMA AL 911
- Dificultad para respirar o hinchazón de labios, lengua o garganta.
- Cambios o pérdida de la visión.
- Dificultad para hablar, confusión, cara caída, debilidad o adormecimiento de un lado del cuerpo, o dolor de cabeza intenso y repentino.$t$
where not exists (select 1 from public.recommendation_templates where title = $t$Cuidados después de tu relleno bioestimulador Modelha Densify II$t$);

insert into public.recommendation_templates (title, service_codes, body)
select $t$Cuidados después de tu hidratación inyectable (Profhilo, Profhilo Structura y Skinboosters)$t$, array['S-FEEDC747-DF34-4782-A762-C342CB38CA8A', 'S-545F6997-2E5A-4CE6-8D9C-237374AD19A6', 'S-4FF8219E-F7E2-4A61-A81C-BE3AA6F31802']::text[], $t$Tu tratamiento lleva ácido hialurónico a la piel para hidratarla y mejorar su firmeza y luminosidad. El producto se distribuye solo.

CUÁNDO PUEDES VOLVER A
- Tocar la zona: 6 horas
- Maquillaje: 24 horas
- Ejercicio intenso: 24 a 48 horas
- Alcohol: 24 horas
- Sauna y calor intenso: 48 a 72 horas
- Faciales, láser o radiofrecuencia: 2 semanas

QUÉ ES NORMAL
- Bultitos en los puntos de aplicación. Suelen desaparecer entre 1 y 3 días.
- Enrojecimiento, sensibilidad, hinchazón o pequeños moretones.

EN CASA
- No masajees ni presiones los bultitos.
- Esa noche, limpia el rostro con suavidad y con un limpiador sin ácidos ni gránulos.
- Aplica compresas frías envueltas en un paño por 10 a 15 minutos si hay hinchazón. Nunca pongas hielo directo sobre la piel.
- Suspende retinol y ácidos exfoliantes durante 3 días.
- Usa protector solar FPS 50 todos los días.

TUS RESULTADOS
La piel se ve más hidratada en las semanas siguientes. El mejor resultado llega al completar las sesiones de tu plan.

LLÁMANOS DE INMEDIATO SI TIENES
- Dolor intenso o que aumenta en lugar de bajar.
- Piel pálida, blanca, gris, azulada o con manchas moradas en forma de red.
- Hinchazón que aumenta después del segundo día, sobre todo de un solo lado.
- Calor, enrojecimiento que se extiende, pus o fiebre.
- Bultos duros, dolorosos o que crecen, aunque aparezcan semanas después.

ES UNA EMERGENCIA: LLAMA AL 911
- Dificultad para respirar o hinchazón de labios, lengua o garganta.
- Cambios o pérdida de la visión.
- Dificultad para hablar, confusión, cara caída, debilidad o adormecimiento de un lado del cuerpo, o dolor de cabeza intenso y repentino.$t$
where not exists (select 1 from public.recommendation_templates where title = $t$Cuidados después de tu hidratación inyectable (Profhilo, Profhilo Structura y Skinboosters)$t$);

insert into public.recommendation_templates (title, service_codes, body)
select $t$Cuidados después de tu tratamiento regenerador (PDRN, polinucleótidos, Mesoheal y NCTF)$t$, array['PDRN-SALMON', 'S-AD853C46-3703-4FE5-B69F-4171D6C6DAF6', 'NCTF']::text[], $t$Tu tratamiento aplica activos regeneradores e hidratantes en varios puntos de la piel para mejorar su textura, luminosidad e hidratación.

SI TIENES ALERGIA AL PESCADO
Algunos de estos productos provienen del salmón. Si tienes alergia al pescado y no nos lo habías dicho, llámanos hoy mismo aunque te sientas bien.

CUÁNDO PUEDES VOLVER A
- Tocar la zona: 6 horas
- Maquillaje: 24 horas
- Ejercicio intenso: 24 a 48 horas
- Alcohol: 24 horas
- Sauna, piscina y calor: 48 a 72 horas
- Faciales, láser o radiofrecuencia: 2 semanas

QUÉ ES NORMAL
- Pequeños bultitos en los puntos de aplicación. Suelen bajar entre 1 y 3 días.
- Enrojecimiento, sensibilidad, comezón leve o pequeños moretones.

EN CASA
- No masajees, rasques ni presiones los bultitos.
- Esa noche, limpia el rostro con suavidad y con un limpiador sin ácidos ni gránulos.
- Suspende retinol, vitamina C y ácidos exfoliantes durante 3 a 5 días.
- Aplica compresas frías envueltas en un paño por 10 a 15 minutos si hay hinchazón. Nunca pongas hielo directo sobre la piel.
- Usa protector solar FPS 50 todos los días.

TUS RESULTADOS
La luminosidad suele notarse primero. La textura y la hidratación mejoran de forma gradual con las sesiones de tu plan.

LLÁMANOS DE INMEDIATO SI TIENES
- Dolor intenso o que aumenta en lugar de bajar.
- Piel pálida, blanca, gris, azulada o con manchas moradas en forma de red.
- Hinchazón que aumenta después del segundo día, sobre todo de un solo lado.
- Calor, enrojecimiento que se extiende, pus o fiebre.
- Bultos duros, dolorosos o que crecen, aunque aparezcan semanas después.

ES UNA EMERGENCIA: LLAMA AL 911
- Dificultad para respirar o hinchazón de labios, lengua o garganta.
- Cambios o pérdida de la visión.
- Dificultad para hablar, confusión, cara caída, debilidad o adormecimiento de un lado del cuerpo, o dolor de cabeza intenso y repentino.
- Ronchas por todo el cuerpo, mareo intenso o desmayo.$t$
where not exists (select 1 from public.recommendation_templates where title = $t$Cuidados después de tu tratamiento regenerador (PDRN, polinucleótidos, Mesoheal y NCTF)$t$);

insert into public.recommendation_templates (title, service_codes, body)
select $t$Cuidados después de tu peeling$t$, array['PEEL-LUMINOSIDAD', 'PEEL-CLARIFICANTE', 'PEEL-MANDELICO', 'PEEL-CALMANTE', 'PEEL-CATEGORIA']::text[], $t$Tu peeling usa ácidos suaves para renovar la piel. Puede pelarse poco o nada, y también es normal: no mide el resultado.

CUÁNDO PUEDES VOLVER A
- Maquillaje: 24 horas
- Ejercicio intenso: 48 horas
- Sauna, vapor y piscina: 48 horas
- Retinol, vitamina C y ácidos: 5 a 7 días
- Cera y depilación facial: 1 semana
- Sol directo: evítalo toda la serie

QUÉ ES NORMAL
- Enrojecimiento leve, tirantez o resequedad.
- Descamación fina durante unos días.
- Algunos granitos pequeños en la primera semana.

EN CASA
- Usa solo limpiador suave, sérum reparador, crema de barrera y protector solar.
- No frotes, no exfolies y no arranques la piel que se está pelando: hidrátala.
- Usa protector solar FPS 50 cada mañana, también con el día nublado, y repítelo cada 2 horas si estás al sol.

SI TRATAMOS EL CONTORNO DE OJOS
- No uses lentes de contacto ni maquillaje de ojos durante 24 horas.
- Si te entra producto o sientes ardor en el ojo, enjuaga con abundante agua y llámanos.

ANTES DE TU PRÓXIMA SESIÓN
- Suspende el retinol o la tretinoína de 5 a 7 días antes.
- Avísanos si empezaste un medicamento nuevo, sobre todo isotretinoína, o si estás o podrías estar en embarazo.

LLÁMANOS DE INMEDIATO SI TIENES
- Ardor que empeora después de 24 horas.
- Ampollas, costras, pus o heridas abiertas.
- Zonas oscuras que aparecen a los pocos días.
- Fuego labial (herpes) o granitos dolorosos agrupados.

ES UNA EMERGENCIA: LLAMA AL 911
- Dificultad para respirar o hinchazón de labios, lengua o garganta.$t$
where not exists (select 1 from public.recommendation_templates where title = $t$Cuidados después de tu peeling$t$);

insert into public.recommendation_templates (title, service_codes, body)
select $t$Cuidados después de tu peeling Despigmentante o Renovador Intenso$t$, array['PEEL-DESPIG', 'PEEL-RENOVADOR']::text[], $t$Este peeling usa ácido glicólico a una concentración más alta, así que tu piel queda más sensible. Protegerte del sol es lo más importante para evitar manchas.

CUÁNDO PUEDES VOLVER A
- Maquillaje: 24 horas, si la piel está cerrada
- Ejercicio intenso: 48 horas
- Sauna, vapor y piscina: 48 horas
- Retinol, vitamina C y ácidos: 7 días
- Cera y depilación facial: 1 semana
- Sol directo: evítalo toda la serie

QUÉ ES NORMAL
- Enrojecimiento, tirantez y ardor leve los primeros 2 días.
- Descamación fina, por lo general de 2 a 4 días.
- Que algunas manchas se vean un poco más oscuras antes de aclararse.

EN CASA
- Lava el rostro con agua tibia y un limpiador suave, con las manos y sin frotar.
- Aplica sérum reparador y crema de barrera varias veces al día.
- No arranques la piel, aunque esté suelta. Puede dejar marcas.
- Usa protector solar FPS 50 todos los días, sombrero y sombra. Repítelo cada 2 horas si estás al sol.
- Usa tu crema despigmentante solo desde el día que te indicamos.
- Si alguna vez has tenido fuego labial (herpes) y no nos lo dijiste, avísanos hoy.

ANTES DE TU PRÓXIMA SESIÓN
- Suspende el retinol o la tretinoína de 5 a 7 días antes.
- Avísanos si empezaste un medicamento nuevo, sobre todo isotretinoína, o si estás o podrías estar en embarazo.

LLÁMANOS DE INMEDIATO SI TIENES
- Ardor que empeora después de 24 horas, o enrojecimiento que no baja en 48 horas.
- Ampollas, costras, pus o heridas abiertas.
- Zonas oscuras que aparecen a los pocos días.
- Fuego labial (herpes) o granitos dolorosos agrupados.
- Fiebre.

ES UNA EMERGENCIA: LLAMA AL 911
- Dificultad para respirar o hinchazón de labios, lengua o garganta.$t$
where not exists (select 1 from public.recommendation_templates where title = $t$Cuidados después de tu peeling Despigmentante o Renovador Intenso$t$);

insert into public.recommendation_templates (title, service_codes, body)
select $t$Cuidados después de tu tratamiento Cosmelan$t$, array['COSMELAN']::text[], $t$Cosmelan trabaja en dos etapas: la mascarilla que te aplicamos en la clínica y la crema Cosmelan 2 en casa. La constancia y la protección solar son clave para el resultado.

HOY, CON LA MASCARILLA PUESTA
- Ve directo a casa. Evita el sol, la cocina, el carro caliente y cualquier fuente de calor.
- No la toques ni la rasques. Mantenla húmeda con un poco de agua en spray para que no se seque.
- Retírala a la hora exacta que te indicamos, entre 6 y 8 horas después de aplicarla, con abundante agua tibia.
- Si sientes un ardor muy intenso antes de esa hora, retírala y llámanos.
- Seca con toques suaves y aplica la crema Melan Recovery.

LOS PRIMEROS 7 DÍAS
- Lava el rostro con un limpiador suave y agua tibia.
- Aplica Melan Recovery varias veces al día para calmar la tirantez.
- Usa protector solar FPS 50 todos los días y repítelo cada 2 horas si estás al aire libre.
- No arranques la piel que se está pelando.
- Todavía no uses Cosmelan 2.

TU CREMA COSMELAN 2
- Empieza 7 días después de retirar la mascarilla, no antes.
- Aplica una cantidad del tamaño de una arveja en todo el rostro. Evita los ojos, los labios y las comisuras de la nariz.
- Aplícala 2 veces al día, mañana y noche. Después aplica Melan Recovery y, de día, el protector solar Melan 130.
- Si la irritación no te deja seguir, baja a 1 vez al día por un tiempo, avísanos y retoma cuando tu piel se recupere.
- El tratamiento en casa dura 6 meses. No lo suspendas por tu cuenta aunque las manchas mejoren.

CUÁNDO PUEDES VOLVER A
- Maquillaje: cuando calme la irritación
- Ejercicio intenso: 72 horas
- Sauna, piscina y calor: 72 horas
- Retinol, vitamina C y ácidos: cuando te lo indiquemos
- Cera y depilación facial: cuando te lo indiquemos
- Sol directo: evítalo todo el tratamiento

QUÉ ES NORMAL
- Enrojecimiento, calor, tirantez y sensibilidad.
- Descamación que suele empezar entre el día 2 y el 3 y durar varios días.
- Piel sensible durante varias semanas.

EMBARAZO Y LACTANCIA
No uses este tratamiento si estás en embarazo, crees que puedes estarlo o estás lactando. Llámanos antes de continuar.

LLÁMANOS DE INMEDIATO SI TIENES
- Ardor o dolor intenso que no calma con la crema.
- Ampollas, costras, pus o heridas abiertas.
- Hinchazón importante de la cara o los párpados.

ES UNA EMERGENCIA: LLAMA AL 911
- Dificultad para respirar o hinchazón de labios, lengua o garganta.$t$
where not exists (select 1 from public.recommendation_templates where title = $t$Cuidados después de tu tratamiento Cosmelan$t$);

insert into public.recommendation_templates (title, service_codes, body)
select $t$Cuidados después de tus microagujas (microneedling)$t$, array['MICROAGUJAS']::text[], $t$Tu piel tiene microcanales que se cierran en las próximas horas. Lo más importante ahora es mantenerla limpia, hidratada y lejos del sol.

CUÁNDO PUEDES VOLVER A
- Lavar el rostro: 6 a 8 horas
- Maquillaje: 24 horas
- Ejercicio intenso: 48 horas
- Sauna, piscina y calor: 72 horas
- Retinol, vitamina C y ácidos: 5 a 7 días
- Cera y depilación facial: 1 semana

QUÉ ES NORMAL
- Enrojecimiento o tono más oscuro, como una quemadura solar leve.
- Tirantez, sensibilidad, hinchazón o puntitos. Suelen mejorar entre unos días y una semana.
- Resequedad o descamación fina después del segundo día.

PRIMERAS 24 HORAS
- No te toques el rostro sin lavarte las manos y cambia la funda de la almohada.
- Usa solo los productos que te indicamos. Nada de perfumes, aceites ni cremas con activos.
- Evita el sol por completo: usa sombrero y sombra.

LOS DÍAS SIGUIENTES
- Lava con agua tibia y un limpiador suave.
- Aplica una hidratante sencilla, sin fragancia, varias veces al día.
- Usa protector solar mineral FPS 50 todos los días desde el día siguiente.
- No exfolies ni arranques la piel.

TUS RESULTADOS
La mejoría empieza a verse en unas semanas y continúa por varios meses. Algunas personas necesitan más de una sesión.

LLÁMANOS DE INMEDIATO SI TIENES
- Dolor, calor o enrojecimiento que aumenta después del segundo día.
- Pus, costras amarillas o fiebre.
- Fuego labial (herpes) o granitos dolorosos agrupados.
- Manchas nuevas que se oscurecen.

ES UNA EMERGENCIA: LLAMA AL 911
- Dificultad para respirar o hinchazón de labios, lengua o garganta.$t$
where not exists (select 1 from public.recommendation_templates where title = $t$Cuidados después de tus microagujas (microneedling)$t$);

insert into public.recommendation_templates (title, service_codes, body)
select $t$Cuidados después de tu facial$t$, array['FAC-ESENCIAL', 'FAC-PIEL-GLOW', 'FAC-GLASS-SKIN', 'FAC-ACNE']::text[], $t$Tu piel quedó limpia y lista para aprovechar mejor tu rutina. Estos cuidados mantienen el resultado por más tiempo.

CUÁNDO PUEDES VOLVER A
- Maquillaje: al día siguiente
- Ejercicio intenso: 24 horas
- Sauna, piscina y calor: 24 a 48 horas
- Retinol y ácidos: 2 a 3 días
- Cera y depilación facial: 3 a 5 días
- Tu próximo facial: 4 a 6 semanas

QUÉ ES NORMAL
- Enrojecimiento leve o piel sensible por unas horas.
- Algún granito pequeño en los primeros días.

EN CASA
- No frotes ni exfolies tu rostro durante 48 horas.
- Lava con agua tibia y un limpiador suave, mañana y noche.
- Aplica tu hidratante habitual, sin fragancia si tu piel es sensible.
- Usa protector solar FPS 50 todos los días.
- Cambia la funda de la almohada esa misma noche.

SI TE HICIMOS EXTRACCIONES O TIENES ACNÉ
- Pueden quedar puntos rojos o pequeñas costras por 1 a 3 días. No los aprietes ni los arranques.
- Espera a que la piel se calme para volver a tus productos contra el acné, salvo que te indiquemos otra cosa.
- No suspendas los medicamentos que te recetó tu médico sin consultarle.

LLÁMANOS SI TIENES
- Enrojecimiento, ardor o hinchazón que aumenta o dura más de 48 horas.
- Ronchas, ampollas o pus.

ES UNA EMERGENCIA: LLAMA AL 911
- Dificultad para respirar o hinchazón de labios, lengua o garganta.$t$
where not exists (select 1 from public.recommendation_templates where title = $t$Cuidados después de tu facial$t$);

insert into public.recommendation_templates (title, service_codes, body)
select $t$Cuidados después de tu drenaje linfático facial$t$, array['DRENAJE-FACIAL']::text[], $t$El drenaje linfático ayuda a mover el líquido acumulado y a desinflamar el rostro con una presión muy suave.

CUÁNDO PUEDES VOLVER A
- Maquillaje: el mismo día
- Ejercicio suave: el mismo día
- Ejercicio intenso: 24 horas
- Alcohol: 24 horas
- Sauna y calor intenso: 24 horas

QUÉ ES NORMAL
- Ganas de orinar más seguido durante el día.
- Relajación, sueño o cansancio leve.

EN CASA
- Bebe agua según tu sed y evita las comidas muy saladas.
- Duerme con la cabeza un poco elevada esa noche.
- Camina o muévete con suavidad.
- No te hagas masajes fuertes en la cara o el cuello.

LLÁMANOS SI TIENES
- Hinchazón que aumenta, sobre todo de un solo lado.
- Dolor, calor, enrojecimiento o fiebre.
- Un bulto en el cuello que no conocías.

ES UNA EMERGENCIA: LLAMA AL 911
- Dificultad para respirar o hinchazón de labios, lengua o garganta.
- Dolor en el pecho o desmayo.$t$
where not exists (select 1 from public.recommendation_templates where title = $t$Cuidados después de tu drenaje linfático facial$t$);

do $check$
begin
  if (select count(*) from public.recommendation_templates where title in ($t$Cuidados después de tu endolifting de cara y cuello$t$, $t$Cuidados después de tu endolifting de brazos$t$, $t$Cuidados después de tu endolifting de abdomen y espalda$t$, $t$Cuidados después de tu bioestimulador de ácido poliláctico (Sculptra y Reversal NEO)$t$, $t$Cuidados después de tu bioestimulador de hidroxiapatita de calcio (Radiesse y Reversal Core)$t$, $t$Cuidados después de tu bioestimulación de ojeras (Juvelook)$t$, $t$Cuidados después de tu bioestimulación con Revok 50$t$, $t$Cuidados después de tu relleno bioestimulador Modelha Densify II$t$, $t$Cuidados después de tu hidratación inyectable (Profhilo, Profhilo Structura y Skinboosters)$t$, $t$Cuidados después de tu tratamiento regenerador (PDRN, polinucleótidos, Mesoheal y NCTF)$t$, $t$Cuidados después de tu relleno de ácido hialurónico$t$, $t$Cuidados después de tu toxina botulínica (Botox) en cara o cuello$t$, $t$Cuidados después de tu toxina botulínica (Botox) en axilas$t$, $t$Cuidados después de tu hialuronidasa (disolución de ácido hialurónico)$t$, $t$Cuidados después de tu peeling$t$, $t$Cuidados después de tu peeling Despigmentante o Renovador Intenso$t$, $t$Cuidados después de tu tratamiento Cosmelan$t$, $t$Protocolo para hiperpigmentación periocular (ojeras oscuras)$t$, $t$Cuidados después de tus microagujas (microneedling)$t$, $t$Cuidados después de tu facial$t$, $t$Cuidados después de tu drenaje linfático facial$t$, $t$Guía rápida: endoláser de cara y cuello$t$)) <> 22 then
    raise exception 'expected 22 texts';
  end if;
end $check$;

commit;
